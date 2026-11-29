const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();

const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const COOKIE = 'poopers.sid';
const SESSAO_MS = 7 * 24 * 60 * 60 * 1000;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------- Banco de dados ---------- */

const B = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/';

const sv = (id, ch, color, title, description, file, views, likes, daysAgo) => ({
    id,
    channel: ch,
    color,
    title,
    description,
    video_url: `${B}${file}.mp4`,
    thumbnail_url: `${B}images/${file}.jpg`,
    views,
    likes,
    created_at: Date.now() - daysAgo * 864e5
});

function seed() {
    return {
        nextId: 11,

        videos: [
            sv(1, 'Blender Studio', '#e87d0d', 'Big Buck Bunny', 'Um coelho gigante enfrenta três roedores travessos.', 'BigBuckBunny', 120450, 8300, 400),
            sv(2, 'Blender Studio', '#e87d0d', 'Sintel', 'Uma jovem guerreira procura seu dragão.', 'Sintel', 98210, 6100, 300),
            sv(3, 'Blender Studio', '#e87d0d', 'Tears of Steel', 'Ficção científica com efeitos visuais feitos em Blender.', 'TearsOfSteel', 45000, 2100, 200),
            sv(4, 'Blender Studio', '#e87d0d', 'Elephants Dream', 'O primeiro filme aberto do mundo, feito com Blender.', 'ElephantsDream', 30500, 1500, 500),
            sv(5, 'Google Demos', '#1a73e8', 'For Bigger Blazes', 'Demonstração de vídeo curto.', 'ForBiggerBlazes', 12000, 400, 60),
            sv(6, 'Google Demos', '#1a73e8', 'For Bigger Escape', 'Cena de ação para testar reprodução.', 'ForBiggerEscapes', 9800, 310, 45),
            sv(7, 'Google Demos', '#1a73e8', 'For Bigger Fun', 'Vídeo de demonstração divertido.', 'ForBiggerFun', 7600, 250, 30),
            sv(8, 'Canal do Dev', '#2e7d32', 'Aprenda programação em 10 minutos', 'Vídeo de demonstração sobre programação.', 'ForBiggerJoyrides', 15300, 980, 20),
            sv(9, 'Canal do Dev', '#2e7d32', 'Como criar um site do zero', 'HTML, CSS e JavaScript na prática.', 'ForBiggerMeltdowns', 22100, 1700, 10),
            sv(10, 'Canal do Dev', '#2e7d32', 'Subaru Outback na estrada', 'Review de carro fora de estrada.', 'SubaruOutbackOnStreetAndDirt', 5400, 120, 3)
        ],

        comments: [
            { id: 1, video_id: 1, author: 'Marina', body: 'Clássico! Assisto sempre que posso.', created_at: Date.now() - 864e5 * 5 },
            { id: 2, video_id: 1, author: 'Lucas', body: 'Que qualidade de animação para um projeto aberto.', created_at: Date.now() - 864e5 * 2 },
            { id: 3, video_id: 2, author: 'Ana', body: 'A trilha sonora é linda.', created_at: Date.now() - 864e5 }
        ],

        accessCodes: []
    };
}

/* ---------- Carregar banco ---------- */

let db;

try {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
} catch (error) {
    console.log('Banco não encontrado. Criando banco inicial...');
    db = seed();
}

for (const k of ['videos', 'comments', 'accessCodes', 'sessions', 'videoViews', 'videoLikes', 'subscriptions', 'messages']) {
    if (!Array.isArray(db[k])) db[k] = [];
}

if (!Number.isInteger(db.nextId)) db.nextId = 1;

function save() {
    const tmp = DB_FILE + '.tmp';

    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_FILE);
}

/* ---------- Contas: nome aleatório, cor e foto ---------- */

const ALFABETO = 'abcdefghijklmnopqrstuvwxyz0123456789';

// Normaliza para comparar nomes (ignora maiúsculas, acentos e espaços repetidos)
const chaveNome = nome =>
    String(nome || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

function nomeEmUso(nome, ignorarId) {
    const k = chaveNome(nome);

    if (db.accessCodes.some(c => c.id !== ignorarId && chaveNome(c.nome) === k)) {
        return true;
    }

    // Canais que não são contas (exemplos e vídeos antigos)
    return db.videos.some(v => !v.owner && chaveNome(v.channel) === k);
}

function nomeAleatorio() {
    let nome;

    do {
        nome = '';

        for (let i = 0; i < 10; i++) {
            nome += ALFABETO[crypto.randomInt(ALFABETO.length)];
        }
    } while (nomeEmUso(nome));

    return nome;
}

/* ---------- @ (arroba) de cada conta ---------- */

const chaveArroba = a => String(a || '').toLowerCase();

function arrobaEmUso(arroba, ignorarId) {
    const k = chaveArroba(arroba);

    return db.accessCodes.some(c => c.id !== ignorarId && chaveArroba(c.arroba) === k);
}

function arrobaAleatoria() {
    let a;

    do {
        a = '';

        for (let i = 0; i < 8; i++) {
            a += ALFABETO[crypto.randomInt(ALFABETO.length)];
        }
    } while (arrobaEmUso(a));

    return a;
}

const corAleatoria = () => '#' + crypto.randomBytes(3).toString('hex');

// Contas criadas antes desta versão ganham nome aleatório e cor
for (const conta of db.accessCodes) {
    if (!conta.nome) conta.nome = nomeAleatorio();
    if (!conta.color) conta.color = corAleatoria();
    if (conta.foto === undefined) conta.foto = null;
    if (!conta.arroba) conta.arroba = arrobaAleatoria();
}

save();

/* ---------- Configurações do Express ---------- */

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/* ---------- Sessões (guardadas no db.json) ---------- */

function lerCookies(req) {
    const cookies = {};

    for (const parte of String(req.headers.cookie || '').split(';')) {
        const i = parte.indexOf('=');

        if (i < 0) continue;

        try {
            cookies[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim());
        } catch (e) { /* cookie malformado */ }
    }

    return cookies;
}

const hashToken = token =>
    crypto.createHash('sha256').update(token).digest('hex');

app.use((req, res, next) => {
    req.conta = null;

    const token = lerCookies(req)[COOKIE];

    if (token) {
        const h = hashToken(token);
        const sessao = db.sessions.find(s => s.id === h && s.expires > Date.now());

        if (sessao) {
            req.conta = db.accessCodes.find(c => c.id === sessao.contaId) || null;
        }
    }

    next();
});

function criarSessao(conta, res) {
    const token = crypto.randomBytes(32).toString('hex');

    db.sessions = db.sessions.filter(s => s.expires > Date.now());
    db.sessions.push({
        id: hashToken(token),
        contaId: conta.id,
        expires: Date.now() + SESSAO_MS
    });

    res.setHeader(
        'Set-Cookie',
        `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSAO_MS / 1000}`
    );
}

function exigirLogin(req, res, next) {
    if (!req.conta) {
        return res.status(401).json({
            sucesso: false,
            erro: 'Você precisa estar logado!'
        });
    }

    next();
}

/* ---------- Gerar código de acesso (cria uma conta) ---------- */

function gerarCodigoAcesso() {
    let codigo;

    do {
        codigo = crypto.randomBytes(6).toString('hex').toUpperCase();
    } while (db.accessCodes.some(c => c.codigo === codigo));

    const novoCodigo = {
        id: crypto.randomUUID(),
        codigo,
        usado: false,
        created_at: Date.now(),

        // Antes da pessoa personalizar: nome com caracteres aleatórios e sem foto
        nome: nomeAleatorio(),
        foto: null,
        arroba: arrobaAleatoria(),
        color: corAleatoria()
    };

    db.accessCodes.push(novoCodigo);
    save();

    return novoCodigo;
}

app.post('/api/codigos/gerar', (req, res) => {
    try {
        const novoCodigo = gerarCodigoAcesso();

        res.status(201).json({
            sucesso: true,
            codigo: novoCodigo.codigo
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            sucesso: false,
            erro: 'Erro ao gerar código'
        });
    }
});

// A rota GET /api/codigos foi removida: ela mostrava os códigos de TODAS as
// contas para qualquer pessoa, e quem tem um código entra na conta.

/* ---------- Login ---------- */

const tentativas = new Map();

function limiteLogin(req) {
    const ip = req.ip || 'x';
    const t = tentativas.get(ip);

    return t && t.ate > Date.now() && t.falhas >= 10;
}

function registrarFalha(req) {
    const ip = req.ip || 'x';
    let t = tentativas.get(ip);

    if (!t || t.ate <= Date.now()) {
        t = { falhas: 0, ate: Date.now() + 15 * 60 * 1000 };
    }

    t.falhas++;
    tentativas.set(ip, t);
}

app.post('/api/login', (req, res) => {
    const codigo = String(req.body.codigo || '')
        .trim()
        .toUpperCase();

    if (!codigo) {
        return res.status(400).json({
            sucesso: false,
            erro: 'Digite um código de acesso!'
        });
    }

    if (limiteLogin(req)) {
        return res.status(429).json({
            sucesso: false,
            erro: 'Muitas tentativas. Aguarde alguns minutos.'
        });
    }

    const conta = db.accessCodes.find(c => c.codigo === codigo);

    if (!conta) {
        registrarFalha(req);

        return res.status(401).json({
            sucesso: false,
            erro: 'Código de acesso inválido!'
        });
    }

    conta.usado = true;
    criarSessao(conta, res);
    save();

    res.json({
        sucesso: true
    });
});

/* ---------- Dados públicos de uma conta / canal ---------- */

const inscritosDe = canalId =>
    db.subscriptions.filter(s => s.canalId === canalId).length;

const contaPublica = c => ({
    id: c.id,
    nome: c.nome,
    arroba: c.arroba,
    foto: c.foto || null,
    color: c.color
});

// Um canal é uma conta, ou (exemplos / vídeos antigos) um nome de canal solto
const canalKey = v => v.owner || 'canal:' + String(v.channel || '').toLowerCase();

function infoCanal(id) {
    const conta = db.accessCodes.find(c => c.id === id);

    if (conta) {
        return { id, nome: conta.nome, arroba: conta.arroba, foto: conta.foto || null, color: conta.color };
    }

    const v = db.videos.find(x => !x.owner && canalKey(x) === id);

    if (v) {
        return { id, nome: v.channel, arroba: null, foto: null, color: v.color };
    }

    return null;
}

function serializarVideo(v) {
    const key = canalKey(v);
    const canal = infoCanal(key) || { nome: v.channel, arroba: null, foto: null, color: v.color };

    return {
        id: v.id,
        title: v.title,
        description: v.description,
        video_url: v.video_url,
        thumbnail_url: v.thumbnail_url,
        views: v.views,
        likes: v.likes,
        created_at: v.created_at,
        channel: canal.nome,
        channel_id: key,
        channel_foto: canal.foto,
        channel_arroba: canal.arroba || null,
        color: canal.color
    };
}

/* ---------- Verificar sessão ---------- */

app.get('/api/sessao', (req, res) => {
    if (!req.conta) {
        return res.status(401).json({
            logado: false
        });
    }

    const c = req.conta;

    const inscricoes = db.subscriptions
        .filter(s => s.contaId === c.id)
        .map(s => infoCanal(s.canalId))
        .filter(Boolean);

    res.json({
        logado: true,
        conta: {
            ...contaPublica(c),
            codigo: c.codigo,
            inscritos: inscritosDe(c.id),
            inscricoes
        }
    });
});

/* ---------- Logout ---------- */

app.post('/api/logout', (req, res) => {
    const token = lerCookies(req)[COOKIE];

    if (token) {
        const h = hashToken(token);
        db.sessions = db.sessions.filter(s => s.id !== h);
        save();
    }

    res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);

    res.json({
        sucesso: true
    });
});

/* ---------- Proteger home.html ---------- */

// Esta rota precisa ficar antes do express.static.

app.get('/home.html', (req, res) => {
    if (!req.conta) {
        return res.redirect('/index.html');
    }

    res.sendFile(path.join(PUBLIC_DIR, 'home.html'));
});

/* ---------- Arquivos estáticos ---------- */

app.use('/uploads', express.static(UPLOAD_DIR, {
    setHeaders: res => res.setHeader('X-Content-Type-Options', 'nosniff')
}));

app.use(express.static(PUBLIC_DIR));

/* ---------- Upload com Multer ---------- */

// A extensão vem do tipo do arquivo, nunca do nome enviado (evita enviar .html disfarçado)
const EXT_IMAGEM = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp'
};

const EXT_VIDEO = {
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/ogg': '.ogv',
    'video/quicktime': '.mov',
    'video/x-matroska': '.mkv'
};

const storage = multer.diskStorage({
    destination: UPLOAD_DIR,

    filename: (req, file, cb) => {
        const ext = EXT_IMAGEM[file.mimetype] || EXT_VIDEO[file.mimetype] || '.mp4';

        cb(null, crypto.randomBytes(12).toString('hex') + ext);
    }
});

const upload = multer({
    storage,

    limits: {
        fileSize: 1024 * 1024 * 1024
    },

    fileFilter: (req, file, cb) => {
        const ok =
            file.fieldname === 'video'
                ? file.mimetype.startsWith('video/')
                : file.fieldname === 'thumbnail'
                    ? Boolean(EXT_IMAGEM[file.mimetype])
                    : false;

        cb(
            ok ? null : new Error('Tipo de arquivo não permitido'),
            ok
        );
    }

}).fields([
    { name: 'video', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 }
]);

const uploadFoto = multer({
    storage,

    limits: {
        fileSize: 5 * 1024 * 1024
    },

    fileFilter: (req, file, cb) => {
        const ok = file.fieldname === 'foto' && Boolean(EXT_IMAGEM[file.mimetype]);

        cb(
            ok ? null : new Error('A foto precisa ser PNG, JPG, GIF ou WEBP'),
            ok
        );
    }

}).single('foto');

function apagarUpload(url) {
    if (typeof url === 'string' && url.startsWith('/uploads/')) {
        fs.unlink(path.join(UPLOAD_DIR, path.basename(url)), () => {});
    }
}

/* ---------- Personalizar canal (nome e foto) ---------- */

app.post('/api/conta/perfil', exigirLogin, (req, res) => {
    uploadFoto(req, res, err => {
        const arquivo = req.file;
        const cleanup = () => { if (arquivo) fs.unlink(arquivo.path, () => {}); };

        if (err) {
            cleanup();

            return res.status(400).json({
                erro: err.code === 'LIMIT_FILE_SIZE'
                    ? 'A foto é grande demais (máximo 5 MB)'
                    : err.message
            });
        }

        const conta = req.conta;

        const nome = String(req.body.nome === undefined ? conta.nome : req.body.nome)
            .normalize('NFC')
            .replace(/\s+/g, ' ')
            .trim();

        if ([...nome].length < 3 || [...nome].length > 30 || !/^[\p{L}\p{N} _.\-]+$/u.test(nome)) {
            cleanup();

            return res.status(400).json({
                erro: 'O nome deve ter de 3 a 30 caracteres (letras, números, espaço, _ . -).'
            });
        }

        if (nomeEmUso(nome, conta.id)) {
            cleanup();

            return res.status(409).json({
                erro: 'Esse nome já está em uso.'
            });
        }

        let arroba = conta.arroba;

        if (req.body.arroba !== undefined) {
            arroba = String(req.body.arroba).trim().replace(/^@/, '');

            if (!/^[A-Za-z0-9_]{3,20}$/.test(arroba)) {
                cleanup();

                return res.status(400).json({
                    erro: 'O @ deve ter de 3 a 20 caracteres (letras, números ou _).'
                });
            }

            if (arrobaEmUso(arroba, conta.id)) {
                cleanup();

                return res.status(409).json({
                    erro: 'Esse @ já está em uso.'
                });
            }
        }

        conta.arroba = arroba;
        conta.nome = nome;

        if (arquivo) {
            apagarUpload(conta.foto);
            conta.foto = '/uploads/' + arquivo.filename;
        } else if (req.body.remover_foto === '1' || req.body.remover_foto === 'true') {
            apagarUpload(conta.foto);
            conta.foto = null;
        }

        save();

        res.json({
            sucesso: true,
            conta: contaPublica(conta)
        });
    });
});

/* ---------- Vídeos ---------- */

const findVideo = id =>
    db.videos.find(v => v.id === Number(id));

app.get('/api/videos', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();

    const list = db.videos
        .map(serializarVideo)
        .filter(v =>
            !q ||
            [v.title, v.description, v.channel, v.channel_arroba ? '@' + v.channel_arroba : '']
                .some(s => (s || '').toLowerCase().includes(q))
        )
        .sort((a, b) => b.views - a.views);

    res.json(list);
});

app.get('/api/videos/:id', (req, res) => {
    const v = findVideo(req.params.id);

    if (!v) {
        return res.status(404).json({
            erro: 'Vídeo não encontrado'
        });
    }

    const conta = req.conta;

    // Cada conta conta no máximo uma visualização por vídeo
    if (conta && !db.videoViews.some(x => x.videoId === v.id && x.contaId === conta.id)) {
        db.videoViews.push({ videoId: v.id, contaId: conta.id });
        v.views++;
        save();
    }

    const key = canalKey(v);

    res.json({
        ...serializarVideo(v),
        liked: !!conta && db.videoLikes.some(x => x.videoId === v.id && x.contaId === conta.id),
        inscrito: !!conta && db.subscriptions.some(s => s.canalId === key && s.contaId === conta.id),
        inscritos: inscritosDe(key),
        proprio: !!conta && key === conta.id
    });
});

app.get('/api/videos/:id/related', (req, res) => {
    res.json(
        db.videos
            .filter(v => v.id !== Number(req.params.id))
            .sort(() => Math.random() - 0.5)
            .slice(0, 10)
            .map(serializarVideo)
    );
});

/* ---------- Likes (um por conta; clicar de novo remove) ---------- */

app.post('/api/videos/:id/like', exigirLogin, (req, res) => {
    const v = findVideo(req.params.id);

    if (!v) {
        return res.status(404).json({
            erro: 'Vídeo não encontrado'
        });
    }

    const i = db.videoLikes.findIndex(
        x => x.videoId === v.id && x.contaId === req.conta.id
    );

    const liked = i === -1;

    if (liked) {
        db.videoLikes.push({ videoId: v.id, contaId: req.conta.id });
        v.likes++;
    } else {
        db.videoLikes.splice(i, 1);
        v.likes = Math.max(0, v.likes - 1);
    }

    save();

    res.json({
        likes: v.likes,
        liked
    });
});

/* ---------- Canais e inscrições ---------- */

app.get('/api/canais/:id', (req, res) => {
    const canal = infoCanal(req.params.id);

    if (!canal) {
        return res.status(404).json({
            erro: 'Canal não encontrado'
        });
    }

    const conta = req.conta;

    res.json({
        ...canal,
        inscritos: inscritosDe(canal.id),
        inscrito: !!conta && db.subscriptions.some(s => s.canalId === canal.id && s.contaId === conta.id),
        proprio: !!conta && canal.id === conta.id,
        videos: db.videos
            .filter(v => canalKey(v) === canal.id)
            .map(serializarVideo)
            .sort((a, b) => b.created_at - a.created_at)
    });
});

app.post('/api/canais/:id/inscrever', exigirLogin, (req, res) => {
    const canal = infoCanal(req.params.id);

    if (!canal) {
        return res.status(404).json({
            erro: 'Canal não encontrado'
        });
    }

    if (canal.id === req.conta.id) {
        return res.status(400).json({
            erro: 'Você não pode se inscrever no seu próprio canal'
        });
    }

    const i = db.subscriptions.findIndex(
        s => s.canalId === canal.id && s.contaId === req.conta.id
    );

    const inscrito = i === -1;

    if (inscrito) {
        db.subscriptions.push({
            canalId: canal.id,
            contaId: req.conta.id,
            created_at: Date.now()
        });
    } else {
        db.subscriptions.splice(i, 1);
    }

    save();

    res.json({
        inscrito,
        inscritos: inscritosDe(canal.id)
    });
});

/* ---------- Comentários ---------- */

function serializarComentario(c) {
    const conta = c.conta_id && db.accessCodes.find(a => a.id === c.conta_id);

    return {
        id: c.id,
        body: c.body,
        created_at: c.created_at,
        author: conta ? conta.nome : c.author,
        author_foto: conta ? conta.foto || null : null,
        author_arroba: conta ? conta.arroba : null,
        author_color: conta ? conta.color : '#6b7280'
    };
}

app.get('/api/videos/:id/comments', (req, res) => {
    res.json(
        db.comments
            .filter(c => c.video_id === Number(req.params.id))
            .sort((a, b) => b.created_at - a.created_at)
            .map(serializarComentario)
    );
});

app.post('/api/videos/:id/comments', exigirLogin, (req, res) => {
    if (!findVideo(req.params.id)) {
        return res.status(404).json({
            erro: 'Vídeo não encontrado'
        });
    }

    const body = String(req.body.body || '')
        .trim()
        .slice(0, 2000);

    if (!body) {
        return res.status(400).json({
            erro: 'Escreva um comentário'
        });
    }

    db.comments.push({
        id: db.nextId++,
        video_id: Number(req.params.id),
        conta_id: req.conta.id,
        author: req.conta.nome,
        body,
        created_at: Date.now()
    });

    save();

    res.status(201).json({
        sucesso: true
    });
});

/* ---------- Mensagens diretas (DM) ---------- */

const contaPorArroba = a =>
    db.accessCodes.find(c => chaveArroba(c.arroba) === chaveArroba(String(a).replace(/^@/, '')));

const envios = new Map();

// Procurar pessoas pelo @ ou pelo nome
app.get('/api/usuarios', exigirLogin, (req, res) => {
    const q = chaveNome(String(req.query.q || '').replace(/^@/, ''));

    if (!q) return res.json([]);

    res.json(
        db.accessCodes
            .filter(c =>
                c.id !== req.conta.id &&
                (chaveArroba(c.arroba).includes(q) || chaveNome(c.nome).includes(q))
            )
            .slice(0, 8)
            .map(contaPublica)
    );
});

app.get('/api/resumo-mensagens', exigirLogin, (req, res) => {
    res.json({
        nao_lidas: db.messages.filter(m => m.to === req.conta.id && !m.read).length
    });
});

// Lista de conversas
app.get('/api/mensagens', exigirLogin, (req, res) => {
    const eu = req.conta.id;
    const conversas = new Map();

    for (const m of db.messages) {
        if (m.from !== eu && m.to !== eu) continue;

        const outroId = m.from === eu ? m.to : m.from;
        let c = conversas.get(outroId);

        if (!c) {
            const outro = db.accessCodes.find(a => a.id === outroId);

            if (!outro) continue;

            c = { conta: contaPublica(outro), ultima: null, nao_lidas: 0 };
            conversas.set(outroId, c);
        }

        if (!c.ultima || m.created_at >= c.ultima.created_at) {
            c.ultima = { body: m.body, created_at: m.created_at, minha: m.from === eu };
        }

        if (m.to === eu && !m.read) c.nao_lidas++;
    }

    res.json(
        [...conversas.values()].sort((a, b) => b.ultima.created_at - a.ultima.created_at)
    );
});

function outroDaConversa(req, res) {
    const outro = contaPorArroba(req.params.arroba);

    if (!outro) {
        res.status(404).json({ erro: 'Não existe ninguém com esse @' });
        return null;
    }

    if (outro.id === req.conta.id) {
        res.status(400).json({ erro: 'Você não pode mandar mensagem para si mesmo' });
        return null;
    }

    return outro;
}

// Conversa com uma pessoa (abrir marca como lida)
app.get('/api/mensagens/:arroba', exigirLogin, (req, res) => {
    const outro = outroDaConversa(req, res);

    if (!outro) return;

    const eu = req.conta.id;

    const msgs = db.messages
        .filter(m => (m.from === eu && m.to === outro.id) || (m.from === outro.id && m.to === eu))
        .sort((a, b) => a.created_at - b.created_at);

    let mudou = false;

    for (const m of msgs) {
        if (m.to === eu && !m.read) {
            m.read = true;
            mudou = true;
        }
    }

    if (mudou) save();

    res.json({
        conta: contaPublica(outro),
        mensagens: msgs.slice(-300).map(m => ({
            id: m.id,
            minha: m.from === eu,
            body: m.body,
            created_at: m.created_at
        }))
    });
});

app.post('/api/mensagens/:arroba', exigirLogin, (req, res) => {
    const outro = outroDaConversa(req, res);

    if (!outro) return;

    const agora = Date.now();
    const recentes = (envios.get(req.conta.id) || []).filter(t => agora - t < 30000);

    if (recentes.length >= 20) {
        return res.status(429).json({ erro: 'Calma! Você está enviando mensagens rápido demais.' });
    }

    const body = String(req.body.body || '')
        .trim()
        .slice(0, 2000);

    if (!body) {
        return res.status(400).json({ erro: 'Escreva uma mensagem' });
    }

    recentes.push(agora);
    envios.set(req.conta.id, recentes);

    db.messages.push({
        id: db.nextId++,
        from: req.conta.id,
        to: outro.id,
        body,
        created_at: agora,
        read: false
    });

    save();

    res.status(201).json({ sucesso: true });
});

/* ---------- Publicar vídeos ---------- */

app.post('/api/videos', exigirLogin, (req, res) => {
    upload(req, res, err => {
        const files = req.files || {};

        const cleanup = () => {
            Object.values(files)
                .flat()
                .forEach(f => fs.unlink(f.path, () => {}));
        };

        if (err) {
            cleanup();

            return res.status(400).json({
                erro: err.code === 'LIMIT_FILE_SIZE'
                    ? 'Arquivo grande demais (máximo 1 GB)'
                    : err.message
            });
        }

        const b = req.body;

        const title = String(b.title || '')
            .trim()
            .slice(0, 200);

        const videoFile = files.video && files.video[0];
        const url = String(b.video_url || '').trim();

        if (!title) {
            cleanup();

            return res.status(400).json({
                erro: 'Informe um título'
            });
        }

        if (!videoFile && !/^https?:\/\/.+/i.test(url)) {
            cleanup();

            return res.status(400).json({
                erro: 'Escolha um arquivo de vídeo ou informe uma URL'
            });
        }

        const thumbFile = files.thumbnail && files.thumbnail[0];

        // O canal do vídeo é sempre a conta que está publicando
        const video = {
            id: db.nextId++,
            owner: req.conta.id,
            channel: req.conta.nome,
            color: req.conta.color,
            title,

            description: String(b.description || '')
                .slice(0, 5000),

            video_url: videoFile
                ? '/uploads/' + videoFile.filename
                : url,

            thumbnail_url: thumbFile
                ? '/uploads/' + thumbFile.filename
                : '',

            views: 0,
            likes: 0,
            created_at: Date.now()
        };

        db.videos.push(video);
        save();

        res.status(201).json({
            id: video.id
        });
    });
});

/* ---------- Tratamento de erros ---------- */

app.use((err, req, res, next) => {
    console.error('Erro no servidor:', err);

    if (res.headersSent) {
        return next(err);
    }

    res.status(500).json({
        sucesso: false,
        erro: 'Erro interno do servidor'
    });
});

/* ---------- Iniciar servidor ---------- */

app.listen(PORT, () => {
    console.log('------------------------------');
    console.log('PoopersTube iniciado!');
    console.log('Abra http://localhost:' + PORT);
});
