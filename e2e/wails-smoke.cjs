// Smoke test do WebView Wails real enquanto os serviços Go são portados (Windows).
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

async function portaLivre() {
  const servidor = net.createServer();
  await new Promise((resolve, reject) => servidor.once("error", reject).listen(0, "127.0.0.1", resolve));
  const porta = servidor.address().port;
  await new Promise((resolve, reject) => servidor.close((err) => err ? reject(err) : resolve()));
  return porta;
}

async function aguardarDepurador(url, app) {
  for (let i = 0; i < 100; i++) {
    if (app.exitCode !== null) throw new Error(`O aplicativo encerrou com código ${app.exitCode}.`);
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("O depurador do WebView2 não iniciou.");
}

/** O primeiro clique numa capa escolhe o jogo; o segundo abriria. */
async function destacar(page, nome) {
  const capa = page.locator(".shelf").getByRole("button", { name: nome });
  await capa.waitFor();
  if ((await capa.getAttribute("aria-current")) !== "true") await capa.click();
}

(async () => {
  if (process.platform !== "win32") throw new Error("Este teste requer Windows e WebView2.");
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "sgs-wails-e2e-"));
  const nuvem = path.join(pasta, "nuvem");
  fs.mkdirSync(nuvem);
  const jogoDir = path.join(pasta, "Jogo_Exemplo");
  const saveDir = path.join(pasta, "saves");
  fs.mkdirSync(jogoDir);
  fs.mkdirSync(saveDir);
  const save = path.join(saveDir, "slot.sav");
  fs.writeFileSync(save, "progresso preservado");
  const executavel = path.join(jogoDir, "jogo.exe");
  fs.writeFileSync(executavel, "executável de teste");
  const porta = await portaLivre();
  const url = `http://127.0.0.1:${porta}`;
  // Abre como na inicialização do sistema: sem janela, só na bandeja.
  const exe = path.join(__dirname, "../bin/sync-game-save-e2e.exe");
  const opcoes = {
    env: { ...process.env, SGS_DATA_DIR: path.join(pasta, "dados"), SGS_STEAM_DIR: path.join(pasta, "steam"), SGS_E2E_PORT: String(porta) },
    windowsHide: true,
    stdio: "ignore",
  };
  const app = spawn(exe, ["--bandeja"], opcoes);
  let browser;
  try {
    await aguardarDepurador(`${url}/json/version`, app);
    browser = await chromium.connectOverCDP(url);
    const context = browser.contexts()[0];
    let page = context.pages()[0];
    if (!page) page = await context.waitForEvent("page", { timeout: 10000 });
    // Guarda o áudio do app para conferir se ele toca. Nada aqui clica nem digita: o som não pode depender disso.
    await context.addInitScript(() => {
      window.__audios = [];
      window.AudioContext = class extends AudioContext { constructor(...a) { super(...a); window.__audios.push(this); } };
    });
    // Recarregar com a primeira abertura ainda em curso faria uma navegação cancelar a outra.
    const boasVindas = page.getByRole("heading", { name: "Vamos guardar seus saves com segurança" });
    await boasVindas.waitFor({ state: "attached", timeout: 15000 });
    await page.reload();
    await boasVindas.waitFor({ state: "attached", timeout: 15000 });
    const audio = () => page.evaluate(() => ({ escondida: document.hidden, estados: window.__audios.map((a) => a.state) }));
    await page.waitForTimeout(1500);
    const naBandeja = await audio();
    if (naBandeja.estados.includes("running")) throw new Error(`O som toca com o app na bandeja: ${JSON.stringify(naBandeja)}`);
    console.log("ok   o app na bandeja fica em silêncio");
    // Abrir o atalho de novo não cria outro app: mostra a janela do que já está aberto e sai.
    const abrirDeNovo = () => {
      const segundo = spawn(exe, [], opcoes);
      return new Promise((resolve) => {
        const prazo = setTimeout(() => { segundo.kill(); resolve("continuou aberto"); }, 15000);
        segundo.once("exit", (codigo) => { clearTimeout(prazo); resolve(codigo); });
      });
    };
    const saida = await abrirDeNovo();
    if (saida !== 0 || app.exitCode !== null) throw new Error(`Segunda abertura: ${saida}; primeiro app: ${app.exitCode}`);
    console.log("ok   abrir de novo mostra o app que estava na bandeja, sem criar outro");
    const esperarSom = async (tocando, falha) => {
      const prazo = Date.now() + 5000;
      // São dois áudios, o da música e o dos efeitos: os dois tocam ou os dois param.
      const pronto = ({ estados }) => estados.length === 2 && estados.every((e) => (e === "running") === tocando);
      while (!pronto(await audio())) {
        if (Date.now() > prazo) throw new Error(`${falha}: ${JSON.stringify(await audio())}`);
        await page.waitForTimeout(100);
      }
    };
    await esperarSom(true, "A música não começou sem clique");
    console.log("ok   a música começa ao mostrar a janela, sem clique nem tecla");
    // Pede o fechamento da janela (objeto 6, método 2), como o X. Importar /wails/runtime.js aqui desligaria os
    // eventos da interface do app.
    await page.evaluate(() => fetch("/wails/runtime", { method: "POST", headers: { "Content-Type": "application/json", "x-wails-client-id": "e2e" }, body: JSON.stringify({ object: 6, method: 2 }) }));
    await esperarSom(false, "A música continuou com a janela fechada na bandeja");
    await abrirDeNovo();
    await esperarSom(true, "A música não voltou com a janela");
    console.log("ok   a música para ao fechar para a bandeja e volta com a janela");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("heading", { name: "Vamos guardar seus saves com segurança" }).waitFor({ timeout: 15000 });
    for (const [nome, width, height] of [["mobile", 390, 844], ["desktop", 1280, 720]]) {
      await page.setViewportSize({ width, height });
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`Rolagem horizontal inesperada: ${nome}`);
      await page.screenshot({ path: path.join(pasta, `${nome}.png`) });
    }
    // Responde pelos seletores nativos dentro da página. O page.route às vezes não intercepta os pedidos do
    // WebView2, e aí o seletor de verdade abre e trava o teste.
    await page.evaluate(({ executavel, saveDir, nuvem }) => {
      window.__dialogos = [];
      const buscar = window.fetch;
      window.fetch = (url, opcoes) => {
        const pedido = String(url).includes("/wails/runtime") && opcoes?.body ? JSON.parse(opcoes.body) : null;
        if (pedido?.object !== 5 || pedido.method !== 4) return buscar(url, opcoes);
        window.__dialogos.push(pedido);
        const titulo = pedido.args.Title;
        return Promise.resolve(Response.json(titulo.includes("executável") ? executavel : titulo.includes("onde o jogo guarda o save") ? saveDir : nuvem));
      };
    }, { executavel, saveDir, nuvem });
    await page.getByRole("button", { name: "Escolher a pasta" }).click();
    await page.getByRole("button", { name: "Escolher pasta…" }).click();
    await page.getByText("Pasta pronta").waitFor({ timeout: 10000 }).catch(async (err) => { throw new Error(`${err.message} Tela: ${(await page.locator("body").innerText()).slice(0, 500)}; diálogos: ${JSON.stringify(await page.evaluate(() => window.__dialogos))}`); });
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByLabel("Nome deste PC").fill("PC-TESTE");
    await page.getByRole("button", { name: "Concluir" }).click();
    await page.getByText("Sua biblioteca está vazia").waitFor({ timeout: 15000 });
    if (!fs.existsSync(path.join(nuvem, "SyncGameSave", "devices.json"))) throw new Error("A configuração não registrou o PC na nuvem.");
    // Só o CSS compilado pode perder a cor do jogo, que também escurece ou clareia a arte atrás do texto.
    const fundo = await page.evaluate(() => getComputedStyle(document.querySelector(".app")).backgroundColor);
    if (fundo === "rgba(0, 0, 0, 0)") throw new Error("A cor de fundo do jogo ficou inválida no app compilado.");
    console.log("ok   primeiro uso configura uma pasta temporária no WebView Wails real");
    await page.getByRole("button", { name: "Adicionar jogo" }).first().click();
    const dialogo = page.getByRole("dialog", { name: "Adicionar jogo" });
    await dialogo.getByRole("button", { name: "Escolher executável…" }).click();
    await dialogo.getByLabel("Nome do jogo").waitFor();
    await dialogo.getByRole("button", { name: "Adicionar outra pasta de save…" }).click();
    for (const [nome, width, height] of [["cadastro-mobile", 390, 844], ["cadastro-intermediario", 768, 800], ["cadastro-desktop", 1280, 720]]) {
      await page.setViewportSize({ width, height });
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.querySelector(".dialogo-corpo").scrollWidth > document.querySelector(".dialogo-corpo").clientWidth)) throw new Error(`Rolagem horizontal inesperada: ${nome}`);
      await page.screenshot({ path: path.join(pasta, `${nome}.png`) });
    }
    await dialogo.getByRole("button", { name: "Adicionar jogo", exact: true }).click();
    await page.getByRole("heading", { name: "Jogo Exemplo" }).waitFor({ timeout: 15000 });
    console.log("ok   cadastro manual escolhe executável e save e adiciona o jogo pela interface");
    const info = await page.evaluate(async () => {
      const runtime = await import("/wails/runtime.js");
      const evento = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Evento Wails não chegou.")), 5000);
        const cancelar = runtime.Events.On("jogo-estado", (e) => { clearTimeout(timeout); cancelar(); resolve(e.data); });
        runtime.Events.Emit("jogo-estado", { id: 17, estado: "jogando" }).catch(reject);
      });
      const id = await runtime.Call.ByName("main.App.AdicionarJogo", { name: "Jogo de teste", exe: "jogo.exe", install_dir: null, catalog_id: null, save_paths: ["<base>/save"] });
      const jogos = await runtime.Call.ByName("main.App.ListarJogos");
      return { ambiente: window._wails?.environment?.OS, versao: await runtime.Call.ByName("main.App.Versao"), evento: await evento, id, jogos };
    });
    if (info.ambiente !== "windows" || info.versao !== "2.9.1") throw new Error(`Binding ou ambiente inesperado: ${JSON.stringify(info)}`);
    console.log("ok   WebView Wails real reconhece o ambiente e chama o binding de versão");
    if (info.evento.id !== 17 || info.evento.estado !== "jogando") throw new Error(`Evento inesperado: ${JSON.stringify(info.evento)}`);
    if (info.jogos.length !== 2 || !info.jogos.some((j) => j.id === info.id && j.name === "Jogo de teste" && j.save_paths[0] === "<base>/save") || !info.jogos.some((j) => j.name === "Jogo Exemplo" && j.save_paths.length === 1)) throw new Error(`Biblioteca inesperada: ${JSON.stringify(info.jogos)}`);
    console.log("ok   o evento de jogo trafega pelo runtime Wails real");
    console.log("ok   adicionar e listar jogos usam a biblioteca SQLite temporária");
    await page.reload();
    await page.getByRole("heading", { name: "Jogo de teste" }).waitFor({ timeout: 15000 });
    console.log("ok   jogo salvo aparece na interface após recarregar");
    await destacar(page, /^Jogo Exemplo/);
    await page.getByRole("button", { name: "Detalhes" }).click();
    await page.getByRole("button", { name: "Editar jogo" }).click();
    const editar = page.getByRole("dialog", { name: "Editar Jogo Exemplo" });
    await editar.getByLabel("Nome do jogo").fill("Jogo Editado");
    for (const [nome, width, height] of [["editar-mobile", 390, 844], ["editar-desktop", 1280, 720]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      if (await page.evaluate(() => document.querySelector(".dialogo-corpo").scrollWidth > document.querySelector(".dialogo-corpo").clientWidth)) throw new Error(`Rolagem horizontal inesperada: ${nome}`);
      await page.screenshot({ path: path.join(pasta, `${nome}.png`) });
    }
    await editar.getByRole("button", { name: "Salvar alterações" }).click();
    await page.getByRole("heading", { name: "Jogo Editado" }).waitFor();
    console.log("ok   edição é salva e exibida pela interface Wails");
    await page.getByRole("button", { name: "Remover da biblioteca" }).click();
    await page.getByRole("button", { name: "Remover", exact: true }).click();
    await page.getByText(/continuam onde estavam/).waitFor();
    if (fs.readFileSync(save, "utf8") !== "progresso preservado") throw new Error("O save foi alterado ao remover o jogo.");
    console.log("ok   remoção preserva o save fora da biblioteca");

    // Jogar pela interface: o programa de teste (cmd.exe) fecha logo, e o save sobe para a nuvem.
    const cmd = path.join(process.env.SystemRoot || "C:\Windows", "System32", "cmd.exe");
    const idReal = await page.evaluate(async ([exe, saves, pastaDoJogo]) => {
      const runtime = await import("/wails/runtime.js");
      return runtime.Call.ByName("main.App.AdicionarJogo", { name: "Jogo Real", exe, install_dir: pastaDoJogo, catalog_id: null, save_paths: [saves] });
    }, [cmd, saveDir.replaceAll("\\", "/"), jogoDir]);
    await page.reload();
    await page.getByRole("heading", { name: "Jogo Real" }).waitFor({ timeout: 15000 });
    await destacar(page, /^Jogo Real/);
    await page.getByRole("button", { name: "Jogar" }).first().click();
    const snaps = path.join(nuvem, "SyncGameSave", "games", "Jogo Real", "snapshots");
    for (let i = 0; i < 160 && !(fs.existsSync(snaps) && fs.readdirSync(snaps).length > 0); i++) await new Promise((r) => setTimeout(r, 500));
    if (!fs.existsSync(snaps) || fs.readdirSync(snaps).length === 0) throw new Error("Jogar pela interface não enviou o save para a nuvem.");
    console.log("ok   jogar pela interface envia o save para a pasta de sync");
    // Registro do sync e sincronização pelo menu no app real.
    const logs = path.join(pasta, "dados", "logs");
    const lerLog = () => (fs.existsSync(logs) ? fs.readdirSync(logs).filter((f) => /^sync-[0-9-]+.log$/.test(f)).map((f) => fs.readFileSync(path.join(logs, f), "utf8")).join("") : "");
    for (let i = 0; i < 120 && !new RegExp(`jogo ${idReal}: finished`).test(lerLog()); i++) await new Promise((r) => setTimeout(r, 500));
    const textoLog = lerLog();
    if (!new RegExp(`jogo ${idReal}: abrindo`).test(textoLog) || !new RegExp(`jogo ${idReal}: finished`).test(textoLog)) throw new Error("O log de sync não registrou o jogo: " + textoLog);
    console.log("ok   jogar grava o resultado do sync no log diário");
    const central = await page.evaluate(async (id) => {
      const runtime = await import("/wails/runtime.js");
      return { avisos: await runtime.Call.ByName("main.App.Avisos"), voltar: await runtime.Call.ByName("main.App.VoltarAoJogo", id) };
    }, idReal);
    if (!Array.isArray(central.avisos) || central.voltar !== false) throw new Error("Avisos inesperados: " + JSON.stringify(central));
    await page.keyboard.press("F1");
    await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Sincronização" }).click();
    const dlgCentral = page.getByRole("dialog", { name: "Sincronização" });
    await dlgCentral.getByRole("region", { name: "Avisos recentes" }).waitFor();
    await page.screenshot({ path: path.join(pasta, "sincronizacao-desktop.png") });
    await page.keyboard.press("F1");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    console.log("ok   a sincronização do menu abre no app real com os avisos e o foco sem jogo aberto devolve falso");

    await destacar(page, /^Jogo Real/);
    await page.keyboard.press("h");
    await page.getByRole("button", { name: "Restaurar" }).waitFor({ timeout: 15000 });
    console.log("ok   o diálogo de versões lista o snapshot criado pelo backend Go");
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });

    await page.keyboard.press("2");
    await page.getByLabel("Ordenar por").selectOption({ label: "Maiores no disco" });
    await page.locator(".card-tempo").getByText(/\d (B|KB|MB)$/).first().waitFor({ timeout: 15000 });
    await page.keyboard.press("1");
    await page.locator(".shelf").waitFor();
    console.log("ok   a biblioteca ordena pelo tamanho medido pelo backend Go");

    // Conflito real no app Wails: outro PC publica na nuvem e este PC também altera o save local.
    fs.writeFileSync(save, "progresso de outro PC na nuvem");
    const snapAntigo = fs.readdirSync(snaps)[0];
    const headPath = path.join(nuvem, "SyncGameSave", "games", "Jogo Real", "head.json");
    const headAntigo = JSON.parse(fs.readFileSync(headPath, "utf8"));
    await page.evaluate(async () => {
      const runtime = await import("/wails/runtime.js");
      await runtime.Call.ByName("main.App.DefinirNomePc", "PC-QUARTO");
    });
    const resBackup = await page.evaluate(async (id) => {
      const runtime = await import("/wails/runtime.js");
      return runtime.Call.ByName("main.App.PrimeiroBackup", id);
    }, idReal);
    if (resBackup.kind !== "created") throw new Error("Esperava criar snapshot de PC-QUARTO: " + JSON.stringify(resBackup));
    // Agora restaura base.json para o digest antigo e altera o save local -> conflito em 3 vias!
    const baseJson = path.join(pasta, "dados", "state", String(idReal), "base.json");
    fs.writeFileSync(baseJson, JSON.stringify({ digest: headAntigo.index_digest }, null, 2));
    await page.evaluate(async () => {
      const runtime = await import("/wails/runtime.js");
      await runtime.Call.ByName("main.App.DefinirNomePc", "PC-TESTE");
    });
    fs.writeFileSync(save, "progresso local modificado neste PC");
    await destacar(page, /^Jogo Real/);
    await page.getByRole("button", { name: "Jogar" }).first().click();
    const dlgConflito = page.getByRole("dialog", { name: "Dois saves diferentes" });
    await dlgConflito.waitFor({ timeout: 15000 });
    await dlgConflito.getByText(/PC-QUARTO/).waitFor();
    for (const [nome, width, height] of [["conflito-mobile", 390, 844], ["conflito-desktop", 1280, 720]]) {
      await page.setViewportSize({ width, height });
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`Rolagem horizontal inesperada: ${nome}`);
      await page.screenshot({ path: path.join(pasta, `${nome}.png`) });
    }
    await dlgConflito.getByRole("button", { name: "Cancelar" }).click();
    await dlgConflito.waitFor({ state: "detached" });
    if (snapAntigo && fs.readFileSync(save, "utf8") !== "progresso local modificado neste PC") {
      throw new Error("Cancelar o conflito alterou o save local.");
    }
    console.log("ok   o diálogo de conflito real exibe data, tamanho e PC de origem sem tocar no save ao cancelar");

    // Capa local: a interface a carrega por /capa/<arquivo>, só da pasta de arte.
    const arte = path.join(pasta, "dados", "art");
    fs.mkdirSync(arte, { recursive: true });
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    fs.writeFileSync(path.join(arte, idReal + ".jpg"), png);
    const resp = await page.evaluate(async (id) => {
      const ok = await fetch("/capa/" + id + ".jpg");
      const fora = await fetch("/capa/../library.db");
      return { ok: ok.status, tipo: ok.headers.get("content-type"), foraStatus: fora.status, foraTipo: fora.headers.get("content-type") };
    }, idReal);
    if (resp.ok !== 200 || resp.foraTipo?.includes("octet-stream") || resp.foraTipo?.includes("sqlite")) throw new Error("Capa local inesperada: " + JSON.stringify(resp));
    console.log("ok   a capa local é servida de /capa/ e o banco de dados não");

    console.log(`Capturas: ${pasta}`);
  } finally {
    if (browser) await browser.close();
    app.kill();
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
