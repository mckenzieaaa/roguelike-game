// ============================================
// 地牢深渊 - Roguelike 肉鸽游戏
// ============================================

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// ---------- 常量 ----------
const TILE_SIZE = 32;
const MAP_WIDTH = 35;
const MAP_HEIGHT = 27;
const FOV_RADIUS = 8;

// 图块类型
const TILE = {
    WALL: 0,
    FLOOR: 1,
    STAIRS: 2,
};

// 实体类型
const ENTITY = {
    PLAYER: 'player',
    SLIME: 'slime',
    SKELETON: 'skeleton',
    GOBLIN: 'goblin',
    BAT: 'bat',
    ORC: 'orc',
    BOSS: 'boss',
    POTION_HP: 'potion_hp',
    POTION_STR: 'potion_str',
    GOLD: 'gold',
    WEAPON: 'weapon',
    ARMOR: 'armor',
};

// ---------- 游戏状态 ----------
let gameState = 'loading'; // loading | playing | gameover | levelup
let floor = 1;
let turn = 0;
let map = [];
let entities = [];
let messages = [];
let playerDirection = 'front'; // front | back | left | right
let walkFrame = 0;
let walkTimer = 0;

// ---------- 玩家 ----------
let player = {
    x: 0,
    y: 0,
    hp: 100,
    maxHp: 100,
    attack: 5,
    defense: 2,
    level: 1,
    xp: 0,
    xpToLevel: 30,
    gold: 0,
    inventory: [],
    maxInventory: 5,
};

// ---------- 精灵图系统 ----------
const SPRITE_PATHS = {
    player: 'sprites/player.png',
    slime: 'sprites/slime.png',
    bat: 'sprites/bat.png',
    skeleton: 'sprites/skeleton.png',
    goblin: 'sprites/goblin.png',
    orc: 'sprites/orc.png',
    boss: 'sprites/boss.png',
    wall: 'sprites/wall.png',
    potion_hp: 'sprites/slime.png', // 道具用现有图占位
    potion_str: 'sprites/slime.png',
    weapon: 'sprites/slime.png',
    armor: 'sprites/slime.png',
    gold: 'sprites/slime.png',
};

const spriteImages = {};
let spritesLoaded = 0;
let totalSprites = 0;

function preloadSprites() {
    totalSprites = Object.keys(SPRITE_PATHS).length;
    return new Promise((resolve) => {
        for (const key in SPRITE_PATHS) {
            const img = new Image();
            img.onload = () => {
                spritesLoaded++;
                if (spritesLoaded === totalSprites) resolve();
            };
            img.onerror = () => {
                spritesLoaded++;
                if (spritesLoaded === totalSprites) resolve();
            };
            img.src = SPRITE_PATHS[key];
            spriteImages[key] = img;
        }
    });
}

// 从精灵图中切出某帧 (列, 行)
function drawSpriteFrame(img, col, row, cols, rows, dx, dy, size) {
    if (img.complete && img.naturalWidth > 0) {
        const sw = img.naturalWidth / cols;
        const sh = img.naturalHeight / rows;
        const sx = col * sw;
        const sy = row * sh;
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, size, size);
    }
}

function drawSprite(img, dx, dy, size) {
    if (img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, dx, dy, size, size);
    } else {
        // 加载失败时的占位
        ctx.fillStyle = '#555';
        ctx.fillRect(dx + 2, dy + 2, size - 4, size - 4);
    }
}

// ---------- 怪物定义 ----------
const ENEMY_TYPES = {
    slime: { name: '史莱姆', color: '#2ecc71', hp: 15, attack: 3, defense: 0, xp: 10, gold: 5, sprite: 'slime' },
    bat: { name: '蝙蝠', color: '#9b59b6', hp: 10, attack: 4, defense: 1, xp: 8, gold: 3, sprite: 'bat' },
    skeleton: { name: '骷髅兵', color: '#bdc3c7', hp: 25, attack: 5, defense: 2, xp: 15, gold: 10, sprite: 'skeleton' },
    goblin: { name: '哥布林', color: '#e67e22', hp: 20, attack: 4, defense: 1, xp: 12, gold: 15, sprite: 'goblin' },
    orc: { name: '兽人', color: '#c0392b', hp: 40, attack: 8, defense: 3, xp: 25, gold: 20, sprite: 'orc' },
    boss: { name: '深渊领主', color: '#e74c3c', hp: 80, attack: 12, defense: 5, xp: 100, gold: 50, sprite: 'boss' },
};

// ---------- 道具定义 ----------
const ITEM_DEFS = {
    potion_hp: { name: '生命药水', char: '❤️', desc: '恢复 30 点生命值', type: 'consumable', color: '#e74c3c' },
    potion_str: { name: '力量药水', char: '💪', desc: '永久增加 3 点攻击力', type: 'consumable', color: '#e67e22' },
    weapon: { name: '铁剑', char: '⚔️', desc: '攻击力 +5', type: 'equipment', stat: 'attack', value: 5, color: '#3498db' },
    armor: { name: '皮甲', char: '🛡️', desc: '防御力 +3', type: 'equipment', stat: 'defense', value: 3, color: '#9b59b6' },
    gold: { name: '金币', char: '💰', desc: '', type: 'gold', color: '#f1c40f' },
};

// ---------- 音效 ----------
function playBeep(freq, duration, type = 'square') {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.value = 0.06;
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        osc.stop(audioCtx.currentTime + duration);
    } catch (e) { /* 静默处理 */ }
}

// ---------- 日志系统 ----------
function addMessage(text, type = 'info') {
    messages.unshift({ text, type, turn });
    if (messages.length > 50) messages.pop();
    updateMessageLog();
}

function updateMessageLog() {
    const log = document.getElementById('log-content');
    log.innerHTML = messages.slice(0, 20).map(m =>
        `<div class="log-entry ${m.type}">[${m.turn}] ${m.text}</div>`
    ).join('');
}

// ---------- UI 更新 ----------
function updateUI() {
    document.getElementById('hp-bar').style.width = `${(player.hp / player.maxHp) * 100}%`;
    document.getElementById('hp-text').textContent = `${player.hp}/${player.maxHp}`;
    document.getElementById('level-text').textContent = `Lv.${player.level}`;
    document.getElementById('xp-bar').style.width = `${(player.xp / player.xpToLevel) * 100}%`;
    document.getElementById('xp-text').textContent = `${player.xp}/${player.xpToLevel}`;
    document.getElementById('atk-text').textContent = player.attack;
    document.getElementById('def-text').textContent = player.defense;
    document.getElementById('floor-text').textContent = `第 ${floor} 层`;
    document.getElementById('gold-text').textContent = player.gold;
    updateInventory();
}

function updateInventory() {
    const slots = document.getElementById('inv-slots');
    let html = '';
    for (let i = 0; i < player.maxInventory; i++) {
        if (i < player.inventory.length) {
            const item = player.inventory[i];
            const def = ITEM_DEFS[item];
            html += `<div class="inv-slot" onclick="useItem(${i})" title="点击使用">
                <span>${def.char} ${def.name}</span>
                <span class="item-key">${i + 1}</span>
            </div>`;
        } else {
            html += `<div class="inv-slot empty">空</div>`;
        }
    }
    slots.innerHTML = html;
}

// ---------- 地图生成 ----------
function generateMap() {
    map = [];
    entities = [];

    for (let y = 0; y < MAP_HEIGHT; y++) {
        map[y] = [];
        for (let x = 0; x < MAP_WIDTH; x++) {
            map[y][x] = TILE.WALL;
        }
    }

    const rooms = [];
    function splitRoom(x, y, w, h, depth) {
        if (depth > 4 || w < 6 || h < 6) {
            if (w >= 4 && h >= 4) {
                rooms.push({ x, y, w, h });
            }
            return;
        }

        const splitH = Math.random() > 0.5;
        if (splitH && h >= 12) {
            const split = Math.floor(h * (0.3 + Math.random() * 0.4));
            splitRoom(x, y, w, split, depth + 1);
            splitRoom(x, y + split, w, h - split, depth + 1);
        } else if (!splitH && w >= 12) {
            const split = Math.floor(w * (0.3 + Math.random() * 0.4));
            splitRoom(x, y, split, h, depth + 1);
            splitRoom(x + split, y, w - split, h, depth + 1);
        } else {
            rooms.push({ x, y, w, h });
        }
    }

    splitRoom(1, 1, MAP_WIDTH - 2, MAP_HEIGHT - 2, 0);

    for (const room of rooms) {
        const rx = room.x + 1;
        const ry = room.y + 1;
        const rw = room.w - 2;
        const rh = room.h - 2;
        for (let y = ry; y < ry + rh && y < MAP_HEIGHT - 1; y++) {
            for (let x = rx; x < rx + rw && x < MAP_WIDTH - 1; x++) {
                map[y][x] = TILE.FLOOR;
            }
        }
    }

    for (let i = 1; i < rooms.length; i++) {
        const a = rooms[i - 1];
        const b = rooms[i];
        const ax = Math.floor(a.x + a.w / 2);
        const ay = Math.floor(a.y + a.h / 2);
        const bx = Math.floor(b.x + b.w / 2);
        const by = Math.floor(b.y + b.h / 2);

        let cx = ax, cy = ay;
        while (cx !== bx || cy !== by) {
            if (cx < MAP_WIDTH - 1 && cy < MAP_HEIGHT - 1 && cx > 0 && cy > 0) {
                map[cy][cx] = TILE.FLOOR;
            }
            if (cx !== bx && Math.random() > 0.3) {
                cx += cx < bx ? 1 : -1;
            } else if (cy !== by) {
                cy += cy < by ? 1 : -1;
            } else if (cx !== bx) {
                cx += cx < bx ? 1 : -1;
            }
        }
    }

    const startRoom = rooms[0];
    player.x = Math.floor(startRoom.x + startRoom.w / 2);
    player.y = Math.floor(startRoom.y + startRoom.h / 2);
    playerDirection = 'front';

    const endRoom = rooms[rooms.length - 1];
    const stairsX = Math.floor(endRoom.x + endRoom.w / 2);
    const stairsY = Math.floor(endRoom.y + endRoom.h / 2);
    map[stairsY][stairsX] = TILE.STAIRS;

    const enemyCount = Math.min(5 + floor * 2, 20);
    for (let i = 0; i < enemyCount; i++) {
        spawnEntity(randomEnemyType(), rooms);
    }

    if (floor % 5 === 0) {
        spawnEntity('boss', [rooms[rooms.length - 1]]);
    }

    const itemCount = 3 + Math.floor(floor / 2);
    const itemTypes = ['potion_hp', 'potion_hp', 'potion_str', 'weapon', 'armor', 'gold', 'gold', 'gold'];
    for (let i = 0; i < itemCount; i++) {
        const type = itemTypes[Math.floor(Math.random() * itemTypes.length)];
        spawnEntity(type, rooms);
    }
}

function randomEnemyType() {
    const pool = floor >= 8 ? ['orc', 'orc', 'skeleton', 'skeleton', 'goblin', 'goblin', 'bat', 'slime'] :
        floor >= 5 ? ['skeleton', 'skeleton', 'goblin', 'goblin', 'bat', 'bat', 'slime'] :
            floor >= 3 ? ['goblin', 'goblin', 'bat', 'bat', 'slime', 'slime'] :
                ['bat', 'bat', 'slime', 'slime'];
    return pool[Math.floor(Math.random() * pool.length)];
}

function spawnEntity(type, rooms) {
    const room = rooms[Math.floor(Math.random() * rooms.length)];
    let ex, ey;
    let attempts = 0;
    do {
        ex = room.x + 2 + Math.floor(Math.random() * (room.w - 4));
        ey = room.y + 2 + Math.floor(Math.random() * (room.h - 4));
        attempts++;
    } while (
        attempts < 50 &&
        (map[ey]?.[ex] !== TILE.FLOOR ||
            (ex === player.x && ey === player.y) ||
            entities.some(e => e.x === ex && e.y === ey))
    );

    if (map[ey]?.[ex] === TILE.FLOOR) {
        entities.push({ type, x: ex, y: ey, ...getEntityStats(type) });
    }
}

function getEntityStats(type) {
    if (ENEMY_TYPES[type]) {
        const base = ENEMY_TYPES[type];
        const scaling = 1 + (floor - 1) * 0.15;
        return {
            name: base.name,
            color: base.color,
            hp: Math.floor(base.hp * scaling),
            maxHp: Math.floor(base.hp * scaling),
            attack: Math.floor(base.attack * scaling),
            defense: Math.floor(base.defense * scaling),
            xp: Math.floor(base.xp * scaling),
            gold: Math.floor(base.gold * scaling),
            isEnemy: true,
            sprite: base.sprite,
        };
    }
    if (ITEM_DEFS[type]) {
        const def = ITEM_DEFS[type];
        return {
            name: def.name,
            char: def.char,
            color: def.color,
            isItem: true,
            itemType: type,
        };
    }
    return {};
}

// ---------- 敌人 AI ----------
function enemyTurn(entity) {
    const dx = player.x - entity.x;
    const dy = player.y - entity.y;
    const dist = Math.abs(dx) + Math.abs(dy);

    if (dist === 1) {
        attackEntity(entity, player);
        return;
    }

    if (dist <= 6) {
        const moves = [];
        if (dx !== 0) moves.push({ x: entity.x + Math.sign(dx), y: entity.y });
        if (dy !== 0) moves.push({ x: entity.x, y: entity.y + Math.sign(dy) });
        if (Math.random() > 0.5) moves.reverse();

        for (const move of moves) {
            if (canMoveTo(move.x, move.y, entity)) {
                entity.x = move.x;
                entity.y = move.y;
                return;
            }
        }
    } else {
        const dirs = [
            { dx: 0, dy: -1 }, { dx: 0, dy: 1 },
            { dx: -1, dy: 0 }, { dx: 1, dy: 0 },
        ];
        const shuffled = dirs.sort(() => Math.random() - 0.5);
        for (const d of shuffled) {
            const nx = entity.x + d.dx;
            const ny = entity.y + d.dy;
            if (canMoveTo(nx, ny, entity)) {
                entity.x = nx;
                entity.y = ny;
                return;
            }
        }
    }
}

function canMoveTo(x, y, entity) {
    if (x < 0 || x >= MAP_WIDTH || y < 0 || y >= MAP_HEIGHT) return false;
    if (map[y][x] === TILE.WALL) return false;
    if (x === player.x && y === player.y) return false;
    for (const e of entities) {
        if (e !== entity && e.x === x && e.y === y && e.isEnemy) return false;
    }
    return true;
}

// ---------- 战斗系统 ----------
function attackEntity(attacker, defender) {
    const isPlayerAttacking = attacker === player;
    const damage = Math.max(1, attacker.attack - defender.defense + Math.floor(Math.random() * 3));

    if (isPlayerAttacking) {
        defender.hp -= damage;
        playBeep(200, 0.08);
        addMessage(`你对 ${defender.name} 造成了 ${damage} 点伤害！`, 'damage');

        if (defender.hp <= 0) {
            killEnemy(defender);
        }
    } else {
        player.hp -= damage;
        playBeep(100, 0.15);
        addMessage(`${attacker.name} 对你造成了 ${damage} 点伤害！`, 'damage');
        updateUI();

        if (player.hp <= 0) {
            gameOver();
        }
    }
}

function killEnemy(enemy) {
    addMessage(`你击杀了 ${enemy.name}！获得 ${enemy.xp} 经验值和 ${enemy.gold} 金币`, 'gold');
    player.xp += enemy.xp;
    player.gold += enemy.gold;
    entities = entities.filter(e => e !== enemy);
    checkLevelUp();
    updateUI();
}

// ---------- 经验值和升级 ----------
function checkLevelUp() {
    if (player.xp >= player.xpToLevel) {
        player.xp -= player.xpToLevel;
        player.level++;
        player.xpToLevel = Math.floor(player.xpToLevel * 1.5);
        player.maxHp += 10;
        player.hp = Math.min(player.hp + 20, player.maxHp);
        playBeep(523, 0.1);
        playBeep(659, 0.1);
        playBeep(784, 0.15);
        addMessage(`🎉 升级！你现在是 Lv.${player.level}`, 'level');
        showLevelUpModal();
        updateUI();
    }
}

function showLevelUpModal() {
    gameState = 'levelup';
    const modal = document.getElementById('levelup-modal');
    const choices = document.getElementById('upgrade-choices');

    const options = [
        { name: '💪 力量强化', desc: '攻击力 +3', apply: () => { player.attack += 3; } },
        { name: '🛡️ 铁壁防御', desc: '防御力 +2', apply: () => { player.defense += 2; } },
        { name: '❤️ 生命源泉', desc: '最大生命值 +20（并恢复 20 HP）', apply: () => { player.maxHp += 20; player.hp = Math.min(player.hp + 20, player.maxHp); } },
    ];

    choices.innerHTML = options.map((opt, i) => `
        <button class="upgrade-btn" onclick="selectUpgrade(${i})">
            <div class="upgrade-name">${opt.name}</div>
            <div class="upgrade-desc">${opt.desc}</div>
        </button>
    `).join('');

    modal.classList.remove('hidden');
    window._upgradeOptions = options;
}

function selectUpgrade(index) {
    window._upgradeOptions[index].apply();
    document.getElementById('levelup-modal').classList.add('hidden');
    gameState = 'playing';
    updateUI();
    drawGame();
}

// ---------- 道具系统 ----------
function pickupItem(entity) {
    if (player.inventory.length >= player.maxInventory) {
        addMessage('背包已满！请丢弃或使用道具后再拾取', 'info');
        return false;
    }
    player.inventory.push(entity.itemType);
    entities = entities.filter(e => e !== entity);
    addMessage(`拾取了 ${entity.name}`, 'item');
    playBeep(600, 0.1);
    updateUI();
    return true;
}

function useItem(index) {
    if (index >= player.inventory.length || gameState !== 'playing') return;

    const itemType = player.inventory[index];
    const def = ITEM_DEFS[itemType];
    if (!def) return;

    if (def.type === 'consumable') {
        player.inventory.splice(index, 1);
        if (itemType === 'potion_hp') {
            const heal = 30;
            const actual = Math.min(heal, player.maxHp - player.hp);
            player.hp = Math.min(player.hp + heal, player.maxHp);
            addMessage(`使用 ${def.name}，恢复了 ${actual} 点生命值`, 'heal');
            playBeep(440, 0.15);
        } else if (itemType === 'potion_str') {
            player.attack += 3;
            addMessage(`使用 ${def.name}，攻击力永久 +3！`, 'item');
            playBeep(523, 0.15);
        }
        updateUI();
        updateInventory();
    } else if (def.type === 'equipment') {
        player.inventory.splice(index, 1);
        if (def.stat === 'attack') {
            player.attack += def.value;
            addMessage(`装备了 ${def.name}，攻击力 +${def.value}！`, 'item');
        } else if (def.stat === 'defense') {
            player.defense += def.value;
            addMessage(`装备了 ${def.name}，防御力 +${def.value}！`, 'item');
        }
        playBeep(660, 0.12);
        updateUI();
        updateInventory();
    }
}

// ---------- 楼层切换 ----------
function nextFloor() {
    floor++;
    player.hp = Math.min(player.hp + 15, player.maxHp);
    addMessage(`⚡ 你进入了第 ${floor} 层！恢复了 15 点生命值`, 'level');
    playBeep(523, 0.08);
    playBeep(659, 0.08);
    playBeep(784, 0.12);
    generateMap();
    updateUI();
    drawGame();
}

// ---------- 游戏结束 ----------
function gameOver() {
    gameState = 'gameover';
    playBeep(150, 0.2);
    playBeep(100, 0.3);
    const modal = document.getElementById('game-over-modal');
    document.getElementById('modal-title').textContent = '💀 你死了';
    document.getElementById('modal-message').textContent = '冒险在此终结...';
    document.getElementById('modal-stats').innerHTML = `
        🏔️ 到达层数：第 ${floor} 层<br>
        ⚡ 角色等级：Lv.${player.level}<br>
        🗡️ 攻击力：${player.attack}<br>
        🛡️ 防御力：${player.defense}<br>
        💰 金币：${player.gold}
    `;
    modal.classList.remove('hidden');
}

// ---------- 渲染 ----------
function drawGame() {
    canvas.width = MAP_WIDTH * TILE_SIZE;
    canvas.height = MAP_HEIGHT * TILE_SIZE;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 绘制地图
    for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
            const px = x * TILE_SIZE;
            const py = y * TILE_SIZE;
            const dist = Math.sqrt((x - player.x) ** 2 + (y - player.y) ** 2);
            const visible = dist <= FOV_RADIUS;

            if (!visible) {
                ctx.fillStyle = '#0a0a12';
                ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
                continue;
            }

            const brightness = 1 - dist / FOV_RADIUS;
            const alpha = 0.5 + brightness * 0.5;

            if (map[y][x] === TILE.WALL) {
                // 用墙的精灵图
                if (spriteImages.wall && spriteImages.wall.complete) {
                    ctx.globalAlpha = alpha;
                    drawSprite(spriteImages.wall, px, py, TILE_SIZE);
                    ctx.globalAlpha = 1;
                } else {
                    ctx.fillStyle = `rgba(44, 62, 80, ${alpha})`;
                    ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
                }
            } else if (map[y][x] === TILE.STAIRS) {
                ctx.fillStyle = `rgba(26, 26, 46, ${alpha})`;
                ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
                // 楼梯装饰
                ctx.fillStyle = `rgba(155, 89, 182, ${alpha})`;
                ctx.fillRect(px + 4, py + 8, TILE_SIZE - 8, 2);
                ctx.fillRect(px + 4, py + 14, TILE_SIZE - 8, 2);
                ctx.fillRect(px + 4, py + 20, TILE_SIZE - 8, 2);
                // 箭头
                ctx.fillStyle = `rgba(187, 134, 252, ${alpha})`;
                ctx.font = 'bold 18px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('▼', px + TILE_SIZE / 2, py + TILE_SIZE / 2 + 2);
            } else {
                // 地板 - 用深色块
                ctx.fillStyle = `rgba(35, 30, 45, ${alpha})`;
                ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
                // 加点纹理
                if ((x + y) % 2 === 0) {
                    ctx.fillStyle = `rgba(45, 40, 55, ${alpha * 0.5})`;
                    ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
                }
            }
        }
    }

    // 绘制敌人
    for (const e of entities) {
        if (!e.isEnemy) continue;
        const dist = Math.sqrt((e.x - player.x) ** 2 + (e.y - player.y) ** 2);
        if (dist > FOV_RADIUS) continue;

        const px = e.x * TILE_SIZE;
        const py = e.y * TILE_SIZE;
        const brightness = 1 - dist / FOV_RADIUS;
        const alpha = 0.6 + brightness * 0.4;

        // 血条
        const hpRatio = e.hp / e.maxHp;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(px, py - 4, TILE_SIZE, 3);
        ctx.fillStyle = hpRatio > 0.5 ? '#2ecc71' : hpRatio > 0.25 ? '#f39c12' : '#e74c3c';
        ctx.fillRect(px, py - 4, TILE_SIZE * hpRatio, 3);

        // 敌人精灵图
        const spriteImg = spriteImages[e.sprite];
        if (spriteImg && spriteImg.complete) {
            ctx.globalAlpha = alpha;
            // Boss 稍大
            if (e.type === 'boss') {
                drawSprite(spriteImg, px - 4, py - 4, TILE_SIZE + 8);
            } else {
                drawSprite(spriteImg, px, py, TILE_SIZE);
            }
            ctx.globalAlpha = 1;
        } else {
            // fallback
            ctx.fillStyle = e.color;
            ctx.globalAlpha = alpha;
            ctx.fillRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
            ctx.globalAlpha = 1;
        }
    }

    // 绘制道具
    for (const e of entities) {
        if (!e.isItem) continue;
        const dist = Math.sqrt((e.x - player.x) ** 2 + (e.y - player.y) ** 2);
        if (dist > FOV_RADIUS) continue;

        const px = e.x * TILE_SIZE;
        const py = e.y * TILE_SIZE;
        const brightness = 1 - dist / FOV_RADIUS;

        // 道具光晕
        const glowAlpha = (Math.sin(Date.now() / 300) * 0.2 + 0.5) * brightness;
        const gradient = ctx.createRadialGradient(
            px + TILE_SIZE / 2, py + TILE_SIZE / 2, 2,
            px + TILE_SIZE / 2, py + TILE_SIZE / 2, TILE_SIZE
        );
        gradient.addColorStop(0, `rgba(241, 196, 15, ${glowAlpha})`);
        gradient.addColorStop(1, 'rgba(241, 196, 15, 0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(px - 4, py - 4, TILE_SIZE + 8, TILE_SIZE + 8);

        // 道具图标（圆圈 + 字符）
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE / 2, py + TILE_SIZE / 2, TILE_SIZE / 2 - 4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(px + TILE_SIZE / 2, py + TILE_SIZE / 2, TILE_SIZE / 2 - 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '16px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(e.char, px + TILE_SIZE / 2, py + TILE_SIZE / 2 + 1);
    }

    // 绘制玩家
    const ppx = player.x * TILE_SIZE;
    const ppy = player.y * TILE_SIZE;
    const playerImg = spriteImages.player;
    if (playerImg && playerImg.complete) {
        // 玩家精灵图是 3列 × 4行
        // 第 0 行: 朝前 (front)
        // 第 1 行: 中间是背面 (back)
        // 第 2 行: 朝左 (left)
        // 第 3 行: 朝右 (right)
        const cols = 3, rows = 4;
        let col = 1, row = 0; // 默认前
        switch (playerDirection) {
            case 'front': col = 1; row = 0; break;
            case 'back':  col = 1; row = 1; break;
            case 'left':  col = 1; row = 2; break;
            case 'right': col = 1; row = 3; break;
        }
        // 走路时切换列做动画
        if (walkFrame > 0) {
            col = (col + walkFrame) % 3;
        }
        drawSpriteFrame(playerImg, col, row, cols, rows, ppx, ppy, TILE_SIZE);
    } else {
        // fallback
        ctx.fillStyle = '#2ecc71';
        ctx.fillRect(ppx + 4, ppy + 4, TILE_SIZE - 8, TILE_SIZE - 8);
        ctx.font = `${TILE_SIZE - 8}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🧙', ppx + TILE_SIZE / 2, ppy + TILE_SIZE / 2);
    }
}

// ---------- 点击交互 ----------
canvas.addEventListener('click', (e) => {
    if (gameState !== 'playing') return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = Math.floor((e.clientX - rect.left) * scaleX / TILE_SIZE);
    const my = Math.floor((e.clientY - rect.top) * scaleY / TILE_SIZE);

    const entity = entities.find(en => en.x === mx && en.y === my);
    const dist = Math.abs(mx - player.x) + Math.abs(my - player.y);

    if (entity && entity.isEnemy && dist === 1) {
        attackEntity(player, entity);
        processEnemyTurns();
        updateUI();
        drawGame();
    } else if (entity && entity.isItem && dist <= 1) {
        if (pickupItem(entity)) {
            processEnemyTurns();
            checkTile();
            updateUI();
            drawGame();
        }
    } else if (dist === 1 && map[my]?.[mx] !== TILE.WALL) {
        const blocked = entities.some(e => e.isEnemy && e.x === mx && e.y === my);
        if (!blocked) {
            if (mx < player.x) playerDirection = 'left';
            else if (mx > player.x) playerDirection = 'right';
            if (my < player.y) playerDirection = 'back';
            else if (my > player.y) playerDirection = 'front';
            player.x = mx;
            player.y = my;
            processEnemyTurns();
            checkTile();
            updateUI();
            drawGame();
        }
    }
});

// ---------- 键盘控制 ----------
document.addEventListener('keydown', (e) => {
    if (gameState === 'gameover' || gameState === 'loading') return;

    if (e.key >= '1' && e.key <= '9' && gameState === 'playing') {
        const idx = parseInt(e.key) - 1;
        if (idx < player.inventory.length) {
            useItem(idx);
        }
        return;
    }

    if (gameState !== 'playing') return;

    let dx = 0, dy = 0;
    switch (e.key.toLowerCase()) {
        case 'w':
        case 'arrowup': dx = 0; dy = -1; playerDirection = 'back'; break;
        case 's':
        case 'arrowdown': dx = 0; dy = 1; playerDirection = 'front'; break;
        case 'a':
        case 'arrowleft': dx = -1; dy = 0; playerDirection = 'left'; break;
        case 'd':
        case 'arrowright': dx = 1; dy = 0; playerDirection = 'right'; break;
        case ' ':
            processEnemyTurns();
            updateUI();
            drawGame();
            return;
        default: return;
    }

    e.preventDefault();

    const nx = player.x + dx;
    const ny = player.y + dy;

    if (nx < 0 || nx >= MAP_WIDTH || ny < 0 || ny >= MAP_HEIGHT) return;
    if (map[ny][nx] === TILE.WALL) return;

    // 走路动画
    walkFrame = 1;
    setTimeout(() => { walkFrame = 0; drawGame(); }, 150);

    const enemy = entities.find(e => e.isEnemy && e.x === nx && e.y === ny);
    if (enemy) {
        attackEntity(player, enemy);
        processEnemyTurns();
        updateUI();
        drawGame();
        return;
    }

    const item = entities.find(e => e.isItem && e.x === nx && e.y === ny);
    if (item) {
        player.x = nx;
        player.y = ny;
        if (pickupItem(item)) {
            processEnemyTurns();
            checkTile();
            updateUI();
            drawGame();
        }
        return;
    }

    player.x = nx;
    player.y = ny;
    processEnemyTurns();
    checkTile();
    updateUI();
    drawGame();
});

function processEnemyTurns() {
    turn++;
    for (const e of entities) {
        if (e.isEnemy) {
            enemyTurn(e);
        }
    }
    if (player.hp <= 0) {
        gameOver();
        updateUI();
        drawGame();
    }
}

function checkTile() {
    if (map[player.y]?.[player.x] === TILE.STAIRS) {
        nextFloor();
    }
}

// ---------- 游戏重置 ----------
function restartGame() {
    player = {
        x: 0, y: 0,
        hp: 100, maxHp: 100,
        attack: 5, defense: 2,
        level: 1, xp: 0, xpToLevel: 30,
        gold: 0,
        inventory: [], maxInventory: 5,
    };
    floor = 1;
    turn = 0;
    messages = [];
    gameState = 'playing';

    document.getElementById('game-over-modal').classList.add('hidden');
    document.getElementById('levelup-modal').classList.add('hidden');
    document.getElementById('item-modal').classList.add('hidden');

    generateMap();
    updateUI();
    updateMessageLog();
    drawGame();
    addMessage('⚔️ 欢迎来到地牢深渊！探索地牢，击败怪物，变得更强！', 'info');
}

document.getElementById('restart-btn').addEventListener('click', restartGame);

// ---------- 启动游戏 ----------
async function init() {
    addMessage('🎨 正在加载精灵图...', 'info');
    await preloadSprites();
    addMessage('✅ 加载完成！', 'info');

    gameState = 'playing';
    generateMap();
    updateUI();
    drawGame();
    addMessage('⚔️ 欢迎来到地牢深渊！探索地牢，击败怪物，变得更强！', 'info');
    addMessage('💡 使用 WASD 或方向键移动', 'info');
}

init();
