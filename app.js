'use strict';
const VERSAO = '1.1.1';

/* ================= Utilidades ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmt = c => brl.format((c || 0) / 100);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const agora = () => new Date().toISOString();
function toast(msg, ms = 2500) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}
function nomeMes(ano, mes, curto = false) {
  const t = new Date(ano, mes, 1).toLocaleDateString('pt-BR', curto ? { month: 'short' } : { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/* ================= Banco local (IndexedDB) ================= */
const DB = {
  db: null,
  abrir() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('financas', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('lancamentos', { keyPath: 'id' });
        db.createObjectStore('categorias', { keyPath: 'id' });
        db.createObjectStore('config', { keyPath: 'chave' });
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  _tx(loja, modo, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(loja, modo); const s = t.objectStore(loja);
      const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  },
  todos(loja) { return this._tx(loja, 'readonly', s => s.getAll()); },
  salvar(loja, obj) { return this._tx(loja, 'readwrite', s => { s.put(obj); }); },
  salvarVarios(loja, lista) { return this._tx(loja, 'readwrite', s => { lista.forEach(o => s.put(o)); }); },
  apagar(loja, id) { return this._tx(loja, 'readwrite', s => { s.delete(id); }); },
  async cfg(chave, valor) {
    if (valor === undefined) {
      const r = await this._tx('config', 'readonly', s => s.get(chave));
      return r ? r.valor : undefined;
    }
    return this.salvar('config', { chave, valor });
  }
};

const CATEGORIAS_PADRAO = [
  ['alimentacao', '🍔', 'Alimentação', 'despesa'], ['mercado', '🛒', 'Mercado', 'despesa'],
  ['transporte', '🚗', 'Transporte', 'despesa'], ['combustivel', '⛽', 'Combustível', 'despesa'],
  ['casa', '🏠', 'Casa', 'despesa'], ['contas', '💡', 'Contas', 'despesa'],
  ['saude', '💊', 'Saúde', 'despesa'], ['lazer', '🎉', 'Lazer', 'despesa'],
  ['compras', '🛍️', 'Compras', 'despesa'], ['educacao', '📚', 'Educação', 'despesa'],
  ['pets', '🐶', 'Pets', 'despesa'], ['outros', '📦', 'Outros', 'despesa'],
  ['salario', '💰', 'Salário', 'receita'], ['extra', '💵', 'Extra', 'receita'],
  ['investimentos', '📈', 'Investimentos', 'receita'], ['outros_rec', '✨', 'Outros', 'receita']
].map(([id, emoji, nome, tipo], i) => ({ id, emoji, nome, tipo, ordem: i }));

/* ================= Estado ================= */
const E = {
  lancamentos: [], categorias: [],
  ano: new Date().getFullYear(), mes: new Date().getMonth(),
  tipoResumo: 'despesa',
  edit: null // lançamento em edição
};
const ativos = () => E.lancamentos.filter(l => !l.excluido);
const catPorId = id => E.categorias.find(c => c.id === id) || { emoji: '❔', nome: 'Sem categoria' };
const doMes = (ano = E.ano, mes = E.mes) => {
  const p = `${ano}-${String(mes + 1).padStart(2, '0')}`;
  return ativos().filter(l => l.data.startsWith(p));
};

/* ================= Renderização ================= */
function renderInicio() {
  const lista = doMes();
  const desp = lista.filter(l => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0);
  const rec = lista.filter(l => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0);
  const hoje = ativos().filter(l => l.data === hojeISO() && l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0);
  $('#mesAtual').textContent = nomeMes(E.ano, E.mes);
  $$('.mesAtualLbl').forEach(e => (e.textContent = nomeMes(E.ano, E.mes)));
  $('#totalDespesas').textContent = fmt(desp);
  $('#totalReceitas').textContent = fmt(rec);
  $('#saldoMes').textContent = fmt(rec - desp);
  $('#totalHoje').textContent = fmt(hoje);

  const cont = $('#listaLancamentos');
  if (!lista.length) { cont.innerHTML = '<div class="vazio">Nenhum lançamento neste mês.<br>Toque em <b>+</b> para adicionar.</div>'; return; }
  const porDia = {};
  lista.sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm))
    .forEach(l => (porDia[l.data] = porDia[l.data] || []).push(l));
  cont.innerHTML = '';
  for (const [dia, itens] of Object.entries(porDia)) {
    const totDia = itens.filter(i => i.tipo === 'despesa').reduce((a, i) => a + i.valor, 0);
    const [y, m, d] = dia.split('-').map(Number);
    const rot = dia === hojeISO() ? 'Hoje' : new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'short' });
    const h = document.createElement('div');
    h.className = 'dia'; h.innerHTML = `<span>${rot}</span><span>${totDia ? '-' + fmt(totDia) : ''}</span>`;
    cont.appendChild(h);
    for (const l of itens) {
      const c = catPorId(l.categoria);
      const b = document.createElement('button');
      b.className = 'item';
      b.innerHTML = `<div class="ic"></div><div class="meio"><div class="nome"></div><div class="desc"></div></div><div class="vl ${l.tipo}"></div>`;
      $('.ic', b).textContent = c.emoji; $('.nome', b).textContent = c.nome;
      $('.desc', b).textContent = l.descricao || '';
      $('.vl', b).textContent = (l.tipo === 'despesa' ? '-' : '+') + fmt(l.valor);
      b.onclick = () => abrirModal(l);
      cont.appendChild(b);
    }
  }
}

function renderResumo() {
  const lista = doMes().filter(l => l.tipo === E.tipoResumo);
  const total = lista.reduce((a, l) => a + l.valor, 0);
  const porCat = {};
  lista.forEach(l => (porCat[l.categoria] = (porCat[l.categoria] || 0) + l.valor));
  const linhas = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  const cont = $('#resumoCategorias');
  if (!linhas.length) cont.innerHTML = '<div class="vazio">Sem dados neste mês.</div>';
  else cont.innerHTML = `<div class="cat-linha"><div class="top"><b>Total</b><b>${fmt(total)}</b></div></div>` +
    linhas.map(([id, v]) => {
      const c = catPorId(id); const p = total ? Math.round(v / total * 100) : 0;
      return `<div class="cat-linha"><div class="top"><span>${c.emoji} ${esc(c.nome)}</span><span>${fmt(v)} · ${p}%</span></div><div class="barra"><i style="width:${p}%"></i></div></div>`;
    }).join('');

  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(E.ano, E.mes - i, 1);
    const v = doMes(d.getFullYear(), d.getMonth()).filter(l => l.tipo === E.tipoResumo).reduce((a, l) => a + l.valor, 0);
    meses.push({ rot: nomeMes(d.getFullYear(), d.getMonth(), true).replace('.', ''), v });
  }
  const max = Math.max(1, ...meses.map(m => m.v));
  $('#resumoMeses').innerHTML = meses.map(m =>
    `<div class="col"><b>${m.v ? Math.round(m.v / 100) : ''}</b><i style="height:${m.v / max * 100}%"></i>${m.rot}</div>`).join('');
}

function renderAjustes() {
  const cont = $('#listaCategorias');
  cont.innerHTML = '';
  E.categorias.filter(c => !c.excluido).sort((a, b) => a.tipo.localeCompare(b.tipo) || a.ordem - b.ordem).forEach(c => {
    const s = document.createElement('span');
    s.innerHTML = `<span></span><button title="Remover">✕</button>`;
    s.firstChild.textContent = `${c.emoji} ${c.nome}${c.tipo === 'receita' ? ' (rec.)' : ''}`;
    s.lastChild.onclick = async () => {
      if (!confirm(`Remover a categoria "${c.nome}"? Lançamentos antigos continuam com ela.`)) return;
      c.excluido = true; c.atualizadoEm = agora(); await DB.salvar('categorias', c); renderTudo();
    };
    cont.appendChild(s);
  });
  Sync.atualizarStatusUI();
}

const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function renderTudo() { renderInicio(); renderResumo(); renderAjustes(); }

/* ================= Modal de lançamento ================= */
let centavos = 0, tipoAtual = 'despesa', catAtual = null;
function abrirModal(l = null) {
  E.edit = l;
  centavos = l ? l.valor : 0; tipoAtual = l ? l.tipo : 'despesa'; catAtual = l ? l.categoria : null;
  $('#inpDescricao').value = l ? (l.descricao || '') : '';
  $('#inpData').value = l ? l.data : hojeISO();
  $('#btnExcluir').hidden = !l;
  atualizarModal();
  $('#modal').hidden = false;
}
function fecharModal() { $('#modal').hidden = true; E.edit = null; }
function atualizarModal() {
  $('#valorDisplay').textContent = fmt(centavos);
  $('#valorDisplay').className = 'valor ' + tipoAtual;
  $$('[data-tipo]').forEach(b => b.classList.toggle('on', b.dataset.tipo === tipoAtual));
  const cats = E.categorias.filter(c => c.tipo === tipoAtual && (!c.excluido || c.id === catAtual)).sort((a, b) => a.ordem - b.ordem);
  if (!cats.some(c => c.id === catAtual)) catAtual = cats[0] ? cats[0].id : null;
  const g = $('#gradeCategorias'); g.innerHTML = '';
  cats.forEach(c => {
    const b = document.createElement('button');
    b.innerHTML = '<span></span><div></div>';
    b.firstChild.textContent = c.emoji; b.lastChild.textContent = c.nome;
    b.classList.toggle('on', c.id === catAtual);
    b.onclick = () => { catAtual = c.id; atualizarModal(); };
    g.appendChild(b);
  });
}
async function salvarLancamento() {
  if (!centavos) { toast('Digite um valor'); return; }
  if (!catAtual) { toast('Escolha uma categoria'); return; }
  const base = E.edit || { id: uid(), criadoEm: agora() };
  const l = { ...base, tipo: tipoAtual, valor: centavos, categoria: catAtual,
    descricao: $('#inpDescricao').value.trim(), data: $('#inpData').value || hojeISO(),
    atualizadoEm: agora(), excluido: false, sincronizado: false };
  await DB.salvar('lancamentos', l);
  const i = E.lancamentos.findIndex(x => x.id === l.id);
  if (i >= 0) E.lancamentos[i] = l; else E.lancamentos.push(l);
  // leva o painel para o mês do lançamento
  const [y, m] = l.data.split('-').map(Number); E.ano = y; E.mes = m - 1;
  const editando = !!E.edit;
  fecharModal(); renderTudo(); toast(editando ? 'Atualizado' : 'Salvo');
  Sync.agendar();
}
async function excluirLancamento() {
  if (!E.edit || !confirm('Excluir este lançamento?')) return;
  const l = { ...E.edit, excluido: true, atualizadoEm: agora(), sincronizado: false };
  await DB.salvar('lancamentos', l);
  E.lancamentos[E.lancamentos.findIndex(x => x.id === l.id)] = l;
  fecharModal(); renderTudo(); toast('Excluído'); Sync.agendar();
}

/* ================= Sincronização Google Planilhas ================= */
const ESCOPO = 'https://www.googleapis.com/auth/drive.file';
const NOME_PLANILHA = 'Finanças App (não renomear abas)';
const CAB_L = ['ID', 'Data', 'Tipo', 'Categoria', 'CategoriaID', 'Descricao', 'Valor', 'Excluido', 'CriadoEm', 'AtualizadoEm'];
const CAB_C = ['ID', 'Emoji', 'Nome', 'Tipo', 'Ordem', 'Excluido', 'AtualizadoEm'];

const Sync = {
  token: null, expira: 0, rodando: false, timer: null, ultimo: null, erro: null,

  tokenValido() { return this.token && Date.now() < this.expira - 60000; },
  redirectUri() { return location.origin + location.pathname.replace(/index\.html$/, ''); },

  // Login por redirecionamento (popup não funciona bem no app da Tela de Início do iPhone)
  async pedirToken(jaConectado) {
    const clientId = await DB.cfg('clientId');
    if (!clientId) throw new Error('Informe o Client ID do Google em Ajustes');
    const state = uid();
    localStorage.setItem('oauthState', state);
    const p = new URLSearchParams({
      client_id: clientId, redirect_uri: this.redirectUri(), response_type: 'token',
      scope: ESCOPO, include_granted_scopes: 'true', state
    });
    if (!jaConectado) p.set('prompt', 'consent');
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + p.toString();
    return new Promise(() => {}); // a página sai daqui
  },

  // Chamado ao abrir: lê o token que o Google devolveu no endereço (#access_token=...)
  async lerRetornoLogin() {
    if (!location.hash || location.hash.length < 2) return false;
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.has('access_token') && !h.has('error')) return false;
    history.replaceState(null, '', location.pathname);
    const esperado = localStorage.getItem('oauthState'); localStorage.removeItem('oauthState');
    if (h.get('error')) { toast('Login do Google: ' + h.get('error'), 5000); return false; }
    if (!esperado || h.get('state') !== esperado) { toast('Login inválido, tente de novo', 4000); return false; }
    this.token = h.get('access_token');
    this.expira = Date.now() + (Number(h.get('expires_in')) || 3600) * 1000;
    localStorage.setItem('gtk', JSON.stringify({ t: this.token, e: this.expira }));
    await DB.cfg('googleConectado', true);
    return true;
  },

  async api(url, opt = {}) {
    const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json', ...(opt.headers || {}) } });
    if (r.status === 401) { this.token = null; throw new Error('Sessão do Google expirou — toque em sincronizar'); }
    if (!r.ok) { const t = await r.text(); throw new Error(`Google ${r.status}: ${t.slice(0, 160)}`); }
    return r.status === 204 ? null : r.json();
  },

  async garantirPlanilha() {
    let id = await DB.cfg('planilhaId');
    if (id) {
      try { await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=spreadsheetId`); return id; }
      catch (e) { if (!/404/.test(e.message)) throw e; id = null; }
    }
    // Procura uma planilha criada pelo app (ex.: reinstalou o app)
    const q = encodeURIComponent(`name='${NOME_PLANILHA}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`);
    const busca = await this.api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&orderBy=createdTime`);
    if (busca.files && busca.files.length) id = busca.files[0].id;
    else {
      const nova = await this.api('https://sheets.googleapis.com/v4/spreadsheets', {
        method: 'POST',
        body: JSON.stringify({
          properties: { title: NOME_PLANILHA, locale: 'pt_BR', timeZone: 'America/Sao_Paulo' },
          sheets: [
            { properties: { title: 'Lancamentos', gridProperties: { frozenRowCount: 1 } } },
            { properties: { title: 'Categorias', gridProperties: { frozenRowCount: 1 } } }
          ]
        })
      });
      id = nova.spreadsheetId;
    }
    await DB.cfg('planilhaId', id);
    return id;
  },

  async lerAba(id, aba) {
    const r = await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${aba}!A2:Z?valueRenderOption=UNFORMATTED_VALUE`);
    return r.values || [];
  },
  async gravarAba(id, aba, cab, linhas) {
    await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${aba}!A:Z:clear`, { method: 'POST', body: '{}' });
    await this.api(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${aba}!A1?valueInputOption=RAW`, {
      method: 'PUT', body: JSON.stringify({ values: [cab, ...linhas] })
    });
  },

  // Junta local + planilha: vence o registro com AtualizadoEm mais recente
  mesclar(locais, remotos) {
    const mapa = new Map(locais.map(o => [o.id, o]));
    for (const r of remotos) {
      const l = mapa.get(r.id);
      if (!l || (r.atualizadoEm || '') > (l.atualizadoEm || '')) mapa.set(r.id, r);
    }
    return [...mapa.values()];
  },

  async sincronizar({ interativo = false } = {}) {
    if (this.rodando) return;
    if (!navigator.onLine) { this.atualizarStatusUI(); return; }
    if (!this.tokenValido()) {
      if (!interativo) { this.atualizarStatusUI(); return; }
      await this.pedirToken(await DB.cfg('googleConectado'));
    }
    this.rodando = true; this.erro = null; this.atualizarStatusUI();
    try {
      const id = await this.garantirPlanilha();
      // Lançamentos
      const remL = (await this.lerAba(id, 'Lancamentos')).filter(r => r[0]).map(r => ({
        id: String(r[0]), data: String(r[1] || ''), tipo: r[2] === 'Receita' ? 'receita' : 'despesa',
        categoria: String(r[4] || ''), descricao: String(r[5] || ''),
        valor: Math.round(Number(String(r[6]).replace(',', '.')) * 100) || 0,
        excluido: r[7] === 'SIM' || r[7] === true, criadoEm: String(r[8] || ''), atualizadoEm: String(r[9] || '')
      }));
      // Categorias
      const remC = (await this.lerAba(id, 'Categorias')).filter(r => r[0]).map(r => ({
        id: String(r[0]), emoji: String(r[1] || '❔'), nome: String(r[2] || ''), tipo: r[3] === 'receita' ? 'receita' : 'despesa',
        ordem: Number(r[4]) || 0, excluido: r[5] === 'SIM' || r[5] === true, atualizadoEm: String(r[6] || '')
      }));
      const cats = this.mesclar(E.categorias, remC);
      const lancs = this.mesclar(E.lancamentos, remL).map(l => ({ ...l, sincronizado: true }));
      const nomeCat = id => (cats.find(c => c.id === id) || {}).nome || '';
      await this.gravarAba(id, 'Categorias', CAB_C, cats.sort((a, b) => a.ordem - b.ordem).map(c =>
        [c.id, c.emoji, c.nome, c.tipo, c.ordem, c.excluido ? 'SIM' : 'NAO', c.atualizadoEm || '']));
      await this.gravarAba(id, 'Lancamentos', CAB_L, lancs.sort((a, b) => a.data.localeCompare(b.data)).map(l =>
        [l.id, l.data, l.tipo === 'receita' ? 'Receita' : 'Despesa', nomeCat(l.categoria), l.categoria, l.descricao || '',
          l.valor / 100, l.excluido ? 'SIM' : 'NAO', l.criadoEm || '', l.atualizadoEm || '']));
      await DB.salvarVarios('categorias', cats);
      await DB.salvarVarios('lancamentos', lancs);
      E.categorias = cats; E.lancamentos = lancs;
      this.ultimo = new Date(); await DB.cfg('ultimoSync', this.ultimo.toISOString());
      renderTudo();
      if (interativo) toast('Sincronizado com o Google Planilhas');
    } catch (e) {
      this.erro = e.message; if (interativo) toast(e.message, 4000);
      console.error(e);
    } finally { this.rodando = false; this.atualizarStatusUI(); }
  },

  agendar() { clearTimeout(this.timer); this.timer = setTimeout(() => this.sincronizar(), 1500); this.atualizarStatusUI(); },

  async atualizarStatusUI() {
    const b = $('#btnSync'), txt = $('#syncTexto');
    const conectado = await DB.cfg('googleConectado');
    const pend = E.lancamentos.filter(l => !l.sincronizado).length;
    b.className = 'sync';
    if (this.rodando) { b.classList.add('girando'); txt.textContent = 'Sincronizando'; }
    else if (!conectado) { txt.textContent = 'Só local'; }
    else if (this.erro) { b.classList.add('erro'); txt.textContent = 'Erro'; }
    else if (pend) { b.classList.add('pend'); txt.textContent = `${pend} pendente${pend > 1 ? 's' : ''}`; }
    else { b.classList.add('ok'); txt.textContent = 'Sincronizado'; }
    const st = $('#statusGoogle');
    if (st) {
      const u = this.ultimo || (await DB.cfg('ultimoSync') && new Date(await DB.cfg('ultimoSync')));
      st.textContent = !conectado ? 'Não conectado.' :
        (this.erro ? 'Erro: ' + this.erro : 'Conectado.') + (u ? ' Última sincronização: ' + u.toLocaleString('pt-BR') : '');
      $('#btnAbrirPlanilha').hidden = !(await DB.cfg('planilhaId'));
      $('#btnDesconectar').hidden = !conectado;
    }
  }
};

/* ================= Excel e backup ================= */
function exportarExcel() {
  if (!window.XLSX) { toast('Biblioteca do Excel ainda carregando'); return; }
  const linhas = ativos().sort((a, b) => a.data.localeCompare(b.data)).map(l => {
    const c = catPorId(l.categoria); const [y, m, d] = l.data.split('-').map(Number);
    return { Data: new Date(y, m - 1, d), Tipo: l.tipo === 'receita' ? 'Receita' : 'Despesa', Categoria: c.nome,
      Descrição: l.descricao || '', Valor: (l.tipo === 'receita' ? 1 : -1) * l.valor / 100 };
  });
  const ws = XLSX.utils.json_to_sheet(linhas, { cellDates: true, dateNF: 'dd/mm/yyyy' });
  ws['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 16 }, { wch: 30 }, { wch: 12 }];
  for (let r = 2; r <= linhas.length + 1; r++) { const c = ws['E' + r]; if (c) c.z = '"R$" #,##0.00;-"R$" #,##0.00'; const d = ws['A' + r]; if (d) d.z = 'dd/mm/yyyy'; }
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Lançamentos');
  baixar(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `financas-${hojeISO()}.xlsx`);
}
function exportarBackup() {
  const dados = { app: 'financas-pwa', versao: VERSAO, geradoEm: agora(), lancamentos: E.lancamentos, categorias: E.categorias };
  baixar(new Blob([JSON.stringify(dados, null, 1)], { type: 'application/json' }), `financas-backup-${hojeISO()}.json`);
}
async function baixar(blob, nome) {
  const arquivo = new File([blob], nome, { type: blob.type });
  // No iPhone, a folha de compartilhar permite "Salvar em Arquivos" / iCloud Drive
  if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
async function restaurarBackup(arq) {
  try {
    const d = JSON.parse(await arq.text());
    if (!Array.isArray(d.lancamentos)) throw new Error('Arquivo inválido');
    if (!confirm(`Restaurar ${d.lancamentos.length} lançamentos? Eles serão mesclados com os atuais.`)) return;
    E.lancamentos = Sync.mesclar(E.lancamentos, d.lancamentos.map(l => ({ ...l, sincronizado: false })));
    E.categorias = Sync.mesclar(E.categorias, d.categorias || []);
    await DB.salvarVarios('lancamentos', E.lancamentos); await DB.salvarVarios('categorias', E.categorias);
    renderTudo(); toast('Backup restaurado'); Sync.agendar();
  } catch (e) { toast('Erro: ' + e.message); }
}

/* ================= Eventos ================= */
function ligarEventos() {
  $$('.abas button').forEach(b => b.onclick = () => {
    $$('.abas button').forEach(x => x.classList.toggle('on', x === b));
    $$('.tela').forEach(t => t.classList.toggle('ativa', t.id === 'tela-' + b.dataset.tela));
    $('#tituloTela').textContent = { inicio: 'Início', resumo: 'Resumo', ajustes: 'Ajustes' }[b.dataset.tela];
    $('#fab').hidden = b.dataset.tela === 'ajustes';
    window.scrollTo(0, 0);
  });
  $$('.seta').forEach(b => b.onclick = () => {
    const d = new Date(E.ano, E.mes + Number(b.dataset.mes), 1); E.ano = d.getFullYear(); E.mes = d.getMonth(); renderTudo();
  });
  $$('[data-tiporesumo]').forEach(b => b.onclick = () => {
    E.tipoResumo = b.dataset.tiporesumo; $$('[data-tiporesumo]').forEach(x => x.classList.toggle('on', x === b)); renderResumo();
  });
  $('#fab').onclick = () => abrirModal();
  $('#btnFechar').onclick = fecharModal;
  $('#modal').onclick = e => { if (e.target.id === 'modal') fecharModal(); };
  $$('[data-tipo]').forEach(b => b.onclick = () => { tipoAtual = b.dataset.tipo; catAtual = null; atualizarModal(); });
  $$('#teclado button').forEach(b => b.onclick = () => {
    const k = b.dataset.k || b.textContent;
    if (k === 'del') centavos = Math.floor(centavos / 10);
    else if (String(centavos).length < 10) centavos = centavos * (k === '00' ? 100 : 10) + (k === '00' ? 0 : Number(k));
    $('#valorDisplay').textContent = fmt(centavos);
  });
  $('#btnSalvar').onclick = salvarLancamento;
  $('#btnExcluir').onclick = excluirLancamento;

  $('#cfgClientId').onchange = e => DB.cfg('clientId', e.target.value.trim());
  $('#btnConectar').onclick = async () => {
    await DB.cfg('clientId', $('#cfgClientId').value.trim());
    try { await Sync.sincronizar({ interativo: true }); } catch (e) { toast(e.message, 4000); }
  };
  $('#btnSync').onclick = async () => {
    if (!(await DB.cfg('googleConectado'))) { $('[data-tela="ajustes"]').click(); toast('Configure o Google em Ajustes'); return; }
    try { await Sync.sincronizar({ interativo: true }); } catch (e) { toast(e.message, 4000); }
  };
  $('#btnAbrirPlanilha').onclick = async () => window.open(`https://docs.google.com/spreadsheets/d/${await DB.cfg('planilhaId')}`, '_blank');
  $('#btnDesconectar').onclick = async () => {
    if (!confirm('Desconectar do Google? Os dados continuam no iPhone e na planilha.')) return;
    if (Sync.token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(Sync.token), { method: 'POST', mode: 'no-cors' }).catch(() => {});
    Sync.token = null; localStorage.removeItem('gtk');
    await DB.cfg('googleConectado', false); await DB.cfg('planilhaId', null); renderAjustes();
  };
  $('#btnExcel').onclick = exportarExcel;
  $('#btnBackup').onclick = exportarBackup;
  $('#inpRestaurar').onchange = e => { if (e.target.files[0]) restaurarBackup(e.target.files[0]); e.target.value = ''; };
  $('#btnAddCat').onclick = async () => {
    const nome = $('#novaCatNome').value.trim(); if (!nome) return toast('Digite o nome da categoria');
    const c = { id: 'c_' + uid().slice(0, 8), emoji: $('#novaCatEmoji').value.trim() || '🏷️', nome,
      tipo: $('#novaCatTipo').value, ordem: E.categorias.length, atualizadoEm: agora(), excluido: false };
    await DB.salvar('categorias', c); E.categorias.push(c);
    $('#novaCatNome').value = ''; $('#novaCatEmoji').value = ''; renderTudo(); Sync.agendar();
  };
  window.addEventListener('online', () => Sync.sincronizar());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Sync.sincronizar(); });
}

/* ================= Início ================= */
(async function iniciar() {
  $('#versao').textContent = VERSAO;
  await DB.abrir();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  E.categorias = await DB.todos('categorias');
  if (!E.categorias.length) {
    const t = agora(); E.categorias = CATEGORIAS_PADRAO.map(c => ({ ...c, atualizadoEm: t, excluido: false }));
    await DB.salvarVarios('categorias', E.categorias);
  }
  E.lancamentos = await DB.todos('lancamentos');
  $('#cfgClientId').value = (await DB.cfg('clientId')) || '';
  try { const g = JSON.parse(localStorage.getItem('gtk') || 'null'); if (g && g.e > Date.now()) { Sync.token = g.t; Sync.expira = g.e; } } catch (_) {}
  ligarEventos(); renderTudo();
  const voltouDoLogin = await Sync.lerRetornoLogin();
  Sync.sincronizar({ interativo: voltouDoLogin });
  if ('serviceWorker' in navigator) (navigator.serviceWorker.controller && navigator.serviceWorker.addEventListener('controllerchange', () => { if (!window._recarregou) { window._recarregou = true; location.reload(); } }), navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })).catch(console.error);
})();
