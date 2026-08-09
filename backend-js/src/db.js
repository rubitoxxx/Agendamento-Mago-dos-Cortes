const { Pool } = require('pg');
require('dotenv').config();

let pool = null;
let useRealDb = false;

if (process.env.DATABASE_URL) {
  try {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes('supabase')
        ? { rejectUnauthorized: false }
        : undefined,
    });
    useRealDb = true;
  } catch (e) {
    console.warn('[AI Studio] PostgreSQL pool error, switching to in-memory mode:', e.message);
    useRealDb = false;
  }
}

// In-Memory Data Store for offline mode / development without live Postgres
const memoryStore = {
  servicos: [
    { id: 1, nome: 'Corte Social / Degradê', preco: 'R$ 35,00', duracao: '30 min', icon: '✂️', descricao: 'Corte masculino tradicional ou moderno', ativo: true, ordem: 1 },
    { id: 2, nome: 'Barba Completa', preco: 'R$ 25,00', duracao: '30 min', icon: '🪒', descricao: 'Alinhamento, toalha quente e pós-barba', ativo: true, ordem: 2 },
    { id: 3, nome: 'Combo Cabelo + Barba', preco: 'R$ 55,00', duracao: '50 min', icon: '💈', descricao: 'Combo completo de cabelo e barba', ativo: true, ordem: 3 },
    { id: 4, nome: 'Sobrancelha', preco: 'R$ 15,00', duracao: '15 min', icon: '✏️', descricao: 'Design e alinhamento de sobrancelha', ativo: true, ordem: 4 }
  ],
  barbeiros: [
    { id: 1, nome: 'Carlos', ativo: true, ordem: 1 },
    { id: 2, nome: 'Rafael', ativo: true, ordem: 2 },
    { id: 3, nome: 'Diego', ativo: true, ordem: 3 }
  ],
  config_horarios: {
    id: 1,
    semana: {
      "0": { aberto: false, horarios: [] },
      "1": { aberto: true, horarios: ["08:00","08:30","09:00","09:30","10:00","10:30","11:00","11:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30","17:00","17:30","18:00","18:30"] },
      "2": { aberto: true, horarios: ["08:00","08:30","09:00","09:30","10:00","10:30","11:00","11:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30","17:00","17:30","18:00","18:30"] },
      "3": { aberto: true, horarios: ["08:00","08:30","09:00","09:30","10:00","10:30","11:00","11:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30","17:00","17:30","18:00","18:30"] },
      "4": { aberto: true, horarios: ["08:00","08:30","09:00","09:30","10:00","10:30","11:00","11:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30","17:00","17:30","18:00","18:30"] },
      "5": { aberto: true, horarios: ["08:00","08:30","09:00","09:30","10:00","10:30","11:00","11:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30","17:00","17:30","18:00","18:30"] },
      "6": { aberto: true, horarios: ["08:00","08:30","09:00","09:30","10:00","10:30","11:00","11:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30"] }
    },
    horarios_extras: {},
    dias_bloqueados: []
  },
  agendamentos: [],
  clientes: [],
  admin_users: [],
  horarios_bloqueados: []
};

let nextIds = {
  servicos: 5,
  barbeiros: 4,
  agendamentos: 1,
  clientes: 1,
  admin_users: 1,
  horarios_bloqueados: 1
};

async function mockQuery(text, params = []) {
  const cleanSql = text.trim().replace(/\s+/g, ' ');
  const sqlUpper = cleanSql.toUpperCase();

  // config_horarios
  if (sqlUpper.includes('CONFIG_HORARIOS')) {
    if (sqlUpper.includes('SELECT')) {
      return { rows: [memoryStore.config_horarios] };
    }
    if (sqlUpper.includes('UPDATE')) {
      if (params[0]) memoryStore.config_horarios.semana = typeof params[0] === 'string' ? JSON.parse(params[0]) : params[0];
      if (params[1]) memoryStore.config_horarios.horarios_extras = typeof params[1] === 'string' ? JSON.parse(params[1]) : params[1];
      if (params[2]) memoryStore.config_horarios.dias_bloqueados = typeof params[2] === 'string' ? JSON.parse(params[2]) : params[2];
      return { rows: [memoryStore.config_horarios] };
    }
  }

  // admin_users
  if (sqlUpper.includes('ADMIN_USERS')) {
    if (sqlUpper.includes('SELECT')) {
      const username = params[0];
      const found = memoryStore.admin_users.find(u => u.username === username);
      return { rows: found ? [found] : [] };
    }
    if (sqlUpper.includes('INSERT')) {
      const user = { id: nextIds.admin_users++, username: params[0], password_hash: params[1] };
      memoryStore.admin_users.push(user);
      return { rows: [user] };
    }
    if (sqlUpper.includes('UPDATE')) {
      const found = memoryStore.admin_users.find(u => u.username === params[1]);
      if (found) found.password_hash = params[0];
      return { rows: found ? [found] : [] };
    }
  }

  // barbeiros
  if (sqlUpper.includes('BARBEIROS')) {
    if (sqlUpper.includes('SELECT')) {
      return { rows: memoryStore.barbeiros.filter(b => sqlUpper.includes('WHERE ATIVO = TRUE') ? b.ativo : true) };
    }
    if (sqlUpper.includes('INSERT')) {
      const b = { id: nextIds.barbeiros++, nome: params[0], ativo: params[1] !== undefined ? params[1] : true, ordem: params[2] || 0 };
      memoryStore.barbeiros.push(b);
      return { rows: [b] };
    }
    if (sqlUpper.includes('UPDATE')) {
      const bid = Number(params[3]);
      const b = memoryStore.barbeiros.find(x => x.id === bid);
      if (b) {
        b.nome = params[0];
        b.ativo = params[1];
        b.ordem = params[2];
      }
      return { rows: b ? [b] : [] };
    }
    if (sqlUpper.includes('DELETE')) {
      const bid = Number(params[0]);
      memoryStore.barbeiros = memoryStore.barbeiros.filter(x => x.id !== bid);
      return { rows: [] };
    }
  }

  // servicos
  if (sqlUpper.includes('SERVICOS')) {
    if (sqlUpper.includes('SELECT')) {
      return { rows: memoryStore.servicos.filter(s => sqlUpper.includes('WHERE ATIVO = TRUE') ? s.ativo : true) };
    }
    if (sqlUpper.includes('INSERT')) {
      const s = { id: nextIds.servicos++, nome: params[0], preco: params[1], duracao: params[2], icon: params[3] || '💈', descricao: params[4] || '', ativo: params[5] !== undefined ? params[5] : true, ordem: params[6] || 0 };
      memoryStore.servicos.push(s);
      return { rows: [s] };
    }
    if (sqlUpper.includes('UPDATE')) {
      const sid = Number(params[6]);
      const s = memoryStore.servicos.find(x => x.id === sid);
      if (s) {
        s.nome = params[0];
        s.preco = params[1];
        s.duracao = params[2];
        s.descricao = params[3];
        s.ativo = params[4];
        s.ordem = params[5];
      }
      return { rows: s ? [s] : [] };
    }
    if (sqlUpper.includes('DELETE')) {
      const sid = Number(params[0]);
      memoryStore.servicos = memoryStore.servicos.filter(x => x.id !== sid);
      return { rows: [] };
    }
  }

  // clientes
  if (sqlUpper.includes('CLIENTES')) {
    if (sqlUpper.includes('SELECT')) {
      if (params.length && sqlUpper.includes('WHERE TELEFONE =')) {
        const found = memoryStore.clientes.find(c => c.telefone === params[0]);
        return { rows: found ? [found] : [] };
      }
      return { rows: [...memoryStore.clientes] };
    }
    if (sqlUpper.includes('INSERT')) {
      const existing = memoryStore.clientes.find(c => c.telefone === params[1]);
      if (existing) {
        const err = new Error('Unique violation');
        err.code = '23505';
        throw err;
      }
      const c = { id: nextIds.clientes++, nome: params[0], telefone: params[1], senha_hash: params[2], created_at: new Date().toISOString() };
      memoryStore.clientes.push(c);
      return { rows: [c] };
    }
    if (sqlUpper.includes('UPDATE')) {
      const cid = Number(params[1]);
      const c = memoryStore.clientes.find(x => x.id === cid);
      if (c) c.senha_hash = params[0];
      return { rows: c ? [c] : [] };
    }
  }

  // horarios_bloqueados
  if (sqlUpper.includes('HORARIOS_BLOQUEADOS')) {
    if (sqlUpper.includes('SELECT')) {
      const dataStr = params[0];
      const rows = dataStr ? memoryStore.horarios_bloqueados.filter(h => h.data === dataStr) : memoryStore.horarios_bloqueados;
      return { rows };
    }
    if (sqlUpper.includes('INSERT')) {
      const item = { id: nextIds.horarios_bloqueados++, data: params[0], horario: params[1] };
      memoryStore.horarios_bloqueados.push(item);
      return { rows: [item] };
    }
    if (sqlUpper.includes('DELETE')) {
      memoryStore.horarios_bloqueados = memoryStore.horarios_bloqueados.filter(h => !(h.data === params[0] && h.horario === params[1]));
      return { rows: [] };
    }
  }

  // agendamentos
  if (sqlUpper.includes('AGENDAMENTOS')) {
    if (sqlUpper.includes('SELECT')) {
      let filtered = [...memoryStore.agendamentos];
      if (sqlUpper.includes('STATUS != \'CANCELADO\'')) {
        filtered = filtered.filter(a => a.status !== 'cancelado');
      }
      if (sqlUpper.includes('CLIENTE_ID =')) {
        filtered = filtered.filter(a => String(a.cliente_id) === String(params[0]));
      } else if (sqlUpper.includes('DATA =')) {
        filtered = filtered.filter(a => a.data === params[0]);
      } else if (params[0] && sqlUpper.includes('LIKE')) {
        filtered = filtered.filter(a => a.telefone.includes(params[0].replace(/%/g, '')));
      }
      return { rows: filtered };
    }
    if (sqlUpper.includes('INSERT')) {
      const dataStr = params[4] || params[6];
      const hor = params[5] || params[7];
      const conflito = memoryStore.agendamentos.find(a => a.data === dataStr && a.horario === hor && a.status !== 'cancelado');
      if (conflito) {
        const err = new Error('Unique violation');
        err.code = '23505';
        throw err;
      }
      const ag = {
        id: nextIds.agendamentos++,
        nome: params[0],
        telefone: params[1] || '',
        servico: params[2],
        preco: params[3],
        duracao: params[4] && typeof params[4] === 'string' && params[4].includes('min') ? params[4] : '30 min',
        barbeiro: params[5] || params[6] || 'Qualquer',
        data: dataStr,
        horario: hor,
        status: sqlUpper.includes('PENDENTE') ? 'pendente' : 'confirmado',
        cliente_id: params[8] || null,
        created_at: new Date().toISOString()
      };
      memoryStore.agendamentos.push(ag);
      return { rows: [ag] };
    }
    if (sqlUpper.includes('UPDATE')) {
      const aid = Number(params[params.length - 1]);
      const ag = memoryStore.agendamentos.find(a => a.id === aid);
      if (ag) {
        if (sqlUpper.includes('STATUS =')) {
          ag.status = params[0];
        } else {
          ag.nome = params[0];
          ag.telefone = params[1];
          ag.servico = params[2];
          ag.preco = params[3];
          ag.data = params[4];
          ag.horario = params[5];
          ag.barbeiro = params[6];
          ag.status = params[7];
        }
      }
      return { rows: ag ? [ag] : [] };
    }
    if (sqlUpper.includes('DELETE')) {
      const aid = Number(params[0]);
      memoryStore.agendamentos = memoryStore.agendamentos.filter(a => a.id !== aid);
      return { rows: [] };
    }
  }

  return { rows: [] };
}

async function query(text, params) {
  if (useRealDb && pool) {
    try {
      return await pool.query(text, params);
    } catch (err) {
      console.warn('[AI Studio] PostgreSQL query error, falling back to mock mode:', err.message);
      return mockQuery(text, params);
    }
  }
  return mockQuery(text, params);
}

async function getClient() {
  if (useRealDb && pool) {
    try {
      return await pool.connect();
    } catch (err) {
      console.warn('[AI Studio] PostgreSQL connect error, mock mode active:', err.message);
    }
  }
  return {
    query: (t, p) => mockQuery(t, p),
    release: () => {},
  };
}

module.exports = { pool, query, getClient };
