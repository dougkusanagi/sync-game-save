// Testes E2E dos fluxos principais, com dados simulados (modo navegador do app).
// Uso: bun run e2e    (sobe o servidor do Vite sozinho e fecha no fim)
// Primeira vez na máquina: bunx playwright install chromium
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");

const PORTA = Number(process.env.PORTA ?? 1420);
const BASE = `http://localhost:${PORTA}/`;

function servidorNoAr() {
  return new Promise((ok) => {
    http.get(BASE, (r) => (r.resume(), ok(true))).on("error", () => ok(false));
  });
}

async function subirServidor() {
  if (await servidorNoAr()) return null;
  const p = spawn("bun", ["node_modules/vite/bin/vite.js", "--port", String(PORTA), "--strictPort"], { cwd: path.join(__dirname, ".."), stdio: "ignore", windowsHide: true });
  for (let i = 0; i < 60; i++) {
    if (await servidorNoAr()) return p;
    await new Promise((r) => setTimeout(r, 500));
  }
  p.kill();
  throw new Error("o servidor do Vite não subiu");
}

// Conta quantas vezes o botão Jogar travou e voltou. O jogo simulado dura menos de 1 s: com a
// máquina ocupada, procurar o botão travado só depois do clique podia chegar tarde.
function contarPartidas() {
  window.__partidas = 0;
  let travado = false;
  new MutationObserver(() => {
    const botao = document.querySelector(".hero .btn-play");
    if (!botao || botao.disabled === travado) return;
    travado = botao.disabled;
    if (!travado) window.__partidas++;
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
}

// Enquanto o jogo roda, Jogar fica travado; ao fechar sem problema, nenhum aviso aparece.
// partidas é 2 quando um diálogo interrompe a primeira tentativa de abrir o jogo.
async function jogoTerminouSemAviso(page, partidas = 1) {
  const jogar = page.locator(".hero").getByRole("button", { name: /Jogar|Jogando/ });
  await page.waitForFunction((n) => window.__partidas >= n, partidas);
  assert.equal(await jogar.count(), 1);
  assert.equal(await page.locator(".toast").count(), 0, "não mostra aviso quando deu tudo certo");
}

/** Configurações, tema, tela cheia e o restante ficam no menu do topo. */
async function peloMenu(page, item) {
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: item }).click();
}

async function adicionarJogo(page) {
  await page.locator(".cap, .hero-title").first().waitFor();
  await page.keyboard.press("n");
}

/** O primeiro clique numa capa escolhe o jogo; o segundo abriria. */
async function destacar(page, nome) {
  const capa = page.locator(".shelf").getByRole("button", { name: nome });
  await capa.waitFor();
  if ((await capa.getAttribute("aria-current")) !== "true") await capa.click();
}

/** Abre a página do jogo pelo Início. */
async function abrirPagina(page, nome) {
  await destacar(page, nome);
  await page.getByRole("button", { name: "Detalhes" }).click();
  await page.locator(".pagina-jogo").waitFor();
}

const testes = [];
const teste = (nome, fn) => testes.push([nome, fn]);

teste("primeiro uso: escolhe a pasta, nomeia o PC e chega à biblioteca vazia", async (page) => {
  await page.goto(`${BASE}?cenario=primeiro-uso`);
  await page.getByRole("button", { name: "Escolher a pasta" }).click();
  await page.getByRole("button", { name: /Escolher pasta/ }).click();
  await page.getByText("Pasta pronta").waitFor();
  await page.getByRole("button", { name: "Continuar" }).click();
  const nome = page.getByLabel("Nome deste PC");
  await nome.fill("PC-QUARTO");
  await page.getByRole("button", { name: "Concluir" }).click();
  await page.getByText("Sua biblioteca está vazia").waitFor();
});

teste("adicionar jogo: reconhece, marca o save e o jogo aparece na lista", async (page) => {
  await page.goto(`${BASE}?cenario=vazio`);
  await page.getByRole("button", { name: "Adicionar jogo" }).first().click();
  await page.getByRole("button", { name: /Escolher pasta do jogo/ }).click();
  await page.getByText("Reconheci este jogo").waitFor();
  assert.equal(await page.getByRole("checkbox").first().isChecked(), true, "o save encontrado vem marcado");
  assert.equal(await page.getByRole("checkbox").nth(1).isChecked(), false, "o save que não existe vem desmarcado");
  await page.getByRole("button", { name: "Adicionar jogo" }).last().click();
  await page.getByRole("heading", { name: "Rogue Legacy" }).waitFor();
});

async function abrirImportacao(page, cenario) {
  await page.goto(`${BASE}?cenario=${cenario}`);
  await adicionarJogo(page);
  await page.getByRole("button", { name: /Importar da Steam e da Epic/ }).click();
  return page.getByRole("dialog", { name: "Importar da Steam e da Epic" });
}

teste("lojas: importa todos das duas lojas e ignora os já importados na próxima busca", async (page) => {
  const dlg = await abrirImportacao(page, "jogos");
  await dlg.getByRole("button", { name: "Importar todos (4)" }).click();
  await dlg.getByText("4 jogos adicionados.").waitFor();
  await dlg.getByRole("button", { name: "Concluir" }).click();
  await adicionarJogo(page);
  await page.getByRole("button", { name: /Importar da Steam e da Epic/ }).click();
  await dlg.getByText(/4 jogos já foram importados/).waitFor();
  await dlg.getByRole("button", { name: "Ligar Celeste à Steam" }).waitFor();
  await dlg.getByRole("checkbox", { name: /Incluir não reconhecidos/ }).check();
  await dlg.getByRole("button", { name: "Importar todos (1)" }).click();
  await dlg.getByText("1 jogo adicionado.").waitFor();
  await dlg.getByRole("button", { name: "Ligar Celeste à Steam" }).click();
  await dlg.getByText("Todos os jogos instalados encontrados já estão na biblioteca.").waitFor();
  assert.equal(await dlg.getByRole("button", { name: /Importar todos/ }).count(), 0);
});

teste("lojas: importa os jogos marcados e respeita a nuvem de cada loja", async (page) => {
  const dlg = await abrirImportacao(page, "jogos");
  await dlg.getByRole("checkbox", { name: /Animal Well/ }).waitFor();
  await dlg.getByText(/Steam · Save na nuvem da Steam; o app guarda cópias/).waitFor();
  await dlg.getByText(/Epic Games · Save sincronizado pelo app/).waitFor();
  // Marcar todos não inclui programas fora do catálogo nem o que já está na biblioteca.
  await dlg.getByRole("checkbox", { name: /Marcar todos \(4\)/ }).check();
  assert.equal(await dlg.getByRole("checkbox", { name: /Blender/ }).isChecked(), false);
  await dlg.getByRole("checkbox", { name: /Gato Roboto/ }).uncheck();
  await dlg.getByRole("button", { name: "Importar 3 jogos" }).click();
  await dlg.getByText("Adicionado. Save enviado.").first().waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll(".importar [role=status]")].filter((e) => e.textContent.startsWith("Adicionado")).length === 3);
  await dlg.getByRole("button", { name: "Concluir" }).click();
  await page.getByRole("button", { name: /Biblioteca/ }).first().click();
  await page.getByRole("button", { name: /Animal Well/ }).first().waitFor();
});

teste("lojas: liga à Steam um jogo adicionado à mão e permite trocar quem sincroniza", async (page) => {
  const dlg = await abrirImportacao(page, "jogos");
  await dlg.getByRole("button", { name: "Ligar Celeste à Steam" }).click();
  await dlg.getByText("Ligado à Steam.").waitFor();
  await dlg.getByRole("button", { name: "Opções do save de Animal Well" }).click();
  await dlg.getByRole("radio", { name: /Sync Game Save/ }).check();
  await dlg.getByText(/Animal Well/).first().waitFor();
  assert.equal(await dlg.getByText(/Steam · Save sincronizado pelo app/).count(), 1);
  await dlg.getByLabel("Procurar na lista").fill("inexistente");
  await dlg.getByText("Nenhum jogo da lista tem esse nome.").waitFor();
});

teste("lojas: jogo na nuvem da Steam aparece em dia e a escolha pode mudar em Editar", async (page) => {
  await page.goto(`${BASE}?cenario=lojas`);
  await destacar(page, /^Hades/);
  await page.locator(".hero").getByText("Nuvem da Steam", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Detalhes" }).click();
  await page.getByRole("button", { name: /Editar/ }).first().click();
  const dlg = page.getByRole("dialog", { name: "Editar Hades" });
  assert.equal(await dlg.getByRole("radio", { name: /Nuvem da Steam/ }).isChecked(), true);
  await dlg.getByRole("radio", { name: /Sync Game Save/ }).check();
  await dlg.getByRole("button", { name: "Salvar alterações" }).click();
  await dlg.waitFor({ state: "detached" });
  await page.locator(".hero").getByText("Sincronizado", { exact: true }).waitFor();
});

async function jogarHades(page) {
  await page.goto(`${BASE}?cenario=loja-espera`);
  await destacar(page, /^Hades/);
  await page.locator(".hero .btn-play").click();
  const dialogo = page.getByRole("dialog", { name: "A Steam precisa da sua resposta" });
  await dialogo.waitFor();
  return dialogo;
}

teste("lojas: avisa quando a Steam espera resposta, mostra a loja e some quando o jogo abre", async (page) => {
  const dialogo = await jogarHades(page);
  await dialogo.getByRole("button", { name: "Ver a Steam" }).click();
  await page.waitForFunction(() => window.__lojaVista);
  // Fechado, o aviso continua no jogo e o botão abre o diálogo de novo.
  await page.keyboard.press("Escape");
  await dialogo.waitFor({ state: "detached" });
  await page.locator(".hero-sync", { hasText: "A Steam precisa da sua resposta" }).waitFor();
  await page.getByRole("button", { name: "Esperando a Steam" }).click();
  await dialogo.waitFor();
  const avisar = (evento) => page.evaluate((e) => window.dispatchEvent(new CustomEvent(e)), evento);
  await avisar("sgs:loja-respondida");
  await dialogo.waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Parar jogo" }).waitFor();
  await avisar("sgs:jogo-fechou");
  await page.locator(".hero-sync", { hasText: "Conferindo o save" }).waitFor();
  await avisar("sgs:save-conferido");
  await page.locator(".hero").getByRole("button", { name: /^Jogar/ }).waitFor();
});

teste("lojas: parar de esperar libera o jogo sem mostrar erro", async (page) => {
  const dialogo = await jogarHades(page);
  await dialogo.getByRole("button", { name: "Parar de esperar" }).click();
  await dialogo.waitFor({ state: "detached" });
  await page.locator(".toast.ok", { hasText: "parou de esperar" }).waitFor();
  await page.locator(".hero").getByRole("button", { name: /^Jogar/ }).waitFor();
});

teste("lojas: a página do jogo oferece ligar à loja que o instalou", async (page) => {
  await page.goto(`${BASE}?cenario=sem-vinculo`);
  await abrirPagina(page, /^Rogue Legacy/);
  await page.getByRole("button", { name: "Ligar à Steam" }).click();
  await page.locator(".toast.ok", { hasText: "agora abre pela Steam" }).waitFor();
  await page.getByRole("button", { name: "Ligar à Steam" }).waitFor({ state: "detached" });
  await page.getByText("O jogo abre pela Steam.").waitFor();
});

teste("avisos: nuvem parada e partida interrompida aparecem uma por vez e podem ser dispensadas", async (page) => {
  await page.goto(`${BASE}?cenario=avisos`);
  await page.locator(".faixa", { hasText: "OneDrive não está aberto" }).getByRole("button", { name: "Entendi" }).click();
  const partida = page.locator(".faixa", { hasText: "A partida de Rogue Legacy" });
  await partida.getByText("já está guardado").waitFor();
  await partida.getByRole("button", { name: "Entendi" }).click();
  await partida.waitFor({ state: "detached" });
  // O problema da nuvem continua à vista em Sincronização.
  await page.keyboard.press("F1");
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: /^Sincronização/ }).click();
  await page.locator(".menu-secao .faixa", { hasText: "OneDrive não está aberto" }).waitFor();
  for (const width of [390, 1000]) {
    await page.setViewportSize({ width, height: 810 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
});

teste("lojas: sem Steam nem Epic, explica e permite voltar", async (page) => {
  const dlg = await abrirImportacao(page, "sem-lojas");
  await dlg.getByText("Não encontrei a Steam nem a Epic Games neste PC.").waitFor();
  await dlg.getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("button", { name: /Escolher pasta do jogo/ }).waitFor();
});

teste("varredura: revisa resultados e adiciona apenas jogo com save", async (page) => {
  await page.goto(BASE + "?cenario=vazio");
  await page.getByRole("button", { name: "Adicionar jogo" }).first().click();
  await page.getByRole("button", { name: /Procurar jogos em uma pasta/ }).click();
  await page.getByRole("button", { name: /Escolher pasta e procurar/ }).click();
  await page.getByText("Acesso negado").waitFor();
  await page.getByRole("button", { name: "Usar Outro candidato" }).click();
  await page.getByText("Pasta do jogo/Saves").waitFor();
  await page.getByRole("button", { name: "Usar Jogo encontrado" }).click();
  await page.getByRole("checkbox", { name: "Adicionar Jogo encontrado" }).waitFor();
  assert.equal(await page.getByRole("checkbox", { name: "Adicionar Outro jogo" }).isDisabled(), true);
  const outro = page.locator("fieldset").filter({ hasText: "C:/Games/Outro" });
  await outro.getByRole("button", { name: /Adicionar pasta de save/ }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("input[type=checkbox]")].some((el) => el.closest("label")?.textContent.includes("Adicionar Outro jogo") && !el.disabled));
  await page.getByRole("checkbox", { name: "Adicionar Jogo encontrado" }).check();
  await page.getByRole("button", { name: "Adicionar selecionados" }).click();
  await page.getByText(/Adicionado .* biblioteca/).waitFor();
  await page.getByRole("button", { name: "Concluir" }).click();
  await page.getByRole("heading", { name: "Jogo encontrado" }).waitFor();
});

teste("varredura: erro parcial preserva os jogos adicionados e permite corrigir", async (page) => {
  await page.goto(BASE + "?cenario=vazio");
  await page.getByRole("button", { name: "Adicionar jogo" }).first().click();
  await page.getByRole("button", { name: /Procurar jogos em uma pasta/ }).click();
  await page.getByRole("button", { name: /Escolher pasta e procurar/ }).click();
  const outro = page.locator("fieldset").filter({ hasText: "C:/Games/Outro" });
  await outro.getByRole("button", { name: /Adicionar pasta de save/ }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("input[type=checkbox]")].some((el) => el.closest("label")?.textContent.includes("Adicionar Outro jogo") && !el.disabled));
  await page.getByRole("checkbox", { name: "Adicionar Jogo encontrado" }).check();
  await outro.getByLabel("Nome do jogo").fill("Jogo encontrado");
  await outro.getByRole("checkbox", { name: "Adicionar Jogo encontrado" }).check();
  await page.getByRole("button", { name: "Adicionar selecionados" }).click();
  await page.getByText("Já existe um jogo com este nome.").waitFor();
  assert.equal(await page.getByText(/Adicionado .* biblioteca/).count(), 1);
  await outro.getByLabel("Nome do jogo").fill("Outro jogo");
  await page.getByRole("button", { name: "Adicionar selecionados" }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("p")].filter((el) => el.textContent.includes("Adicionado à biblioteca")).length === 2);
  await page.getByRole("button", { name: "Concluir" }).click();
  await page.getByRole("button", { name: /Biblioteca/ }).first().click();
  await page.getByRole("button", { name: /Jogo encontrado/ }).first().waitFor();
  await page.getByRole("button", { name: /Outro jogo/ }).first().waitFor();
});

teste("varredura: primeiro backup informa o resultado de cada jogo sem abrir nada", async (page) => {
  await page.goto(BASE + "?cenario=vazio");
  await page.getByRole("button", { name: "Adicionar jogo" }).first().click();
  await page.getByRole("button", { name: /Procurar jogos em uma pasta/ }).click();
  await page.getByRole("button", { name: /Escolher pasta e procurar/ }).click();
  const outro = page.locator("fieldset").filter({ hasText: "C:/Games/Outro" });
  await outro.getByRole("button", { name: /Adicionar pasta de save/ }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("input[type=checkbox]")].some((el) => el.closest("label")?.textContent.includes("Adicionar Outro jogo") && !el.disabled));
  await page.getByRole("checkbox", { name: "Adicionar Jogo encontrado" }).check();
  await page.getByRole("checkbox", { name: "Adicionar Outro jogo" }).check();
  await page.getByRole("button", { name: "Adicionar selecionados" }).click();
  await page.getByText("Primeira cópia do save guardada na pasta de sincronização.").waitFor();
  await page.getByText(/já tem outra versão deste save. Nada foi alterado/).waitFor();
  assert.equal(await page.getByRole("button", { name: "Tentar o backup de novo" }).count(), 0);
});

teste("varredura: backup recusado por outro PC pode ser repetido sem recriar o jogo", async (page) => {
  await page.goto(BASE + "?cenario=backup-ocupado");
  await adicionarJogo(page);
  await page.getByRole("button", { name: /Procurar jogos em uma pasta/ }).click();
  await page.getByRole("button", { name: /Escolher pasta e procurar/ }).click();
  await page.getByRole("checkbox", { name: "Adicionar Jogo encontrado" }).check();
  await page.getByRole("button", { name: "Adicionar selecionados" }).click();
  await page.getByText(/PC-QUARTO está jogando agora/).waitFor();
  await page.getByRole("button", { name: "Tentar o backup de novo" }).click();
  await page.getByText("Primeira cópia do save guardada na pasta de sincronização.").waitFor();
  assert.equal(await page.getByRole("button", { name: "Tentar o backup de novo" }).count(), 0);
  assert.equal(await page.getByText("Adicionado à biblioteca.").count(), 1);
});

teste("menu: F1 abre e fecha, e a sincronização envia os saves e volta ao menu", async (page) => {
  await page.goto(BASE);
  await page.getByRole("button", { name: /Jogar/ }).first().waitFor();
  await page.keyboard.press("F1");
  const menu = page.getByRole("dialog", { name: "Menu" });
  await menu.getByRole("button", { name: "Sincronização" }).click();
  const painel = page.getByRole("dialog", { name: "Sincronização" });
  await painel.getByText(/Sincronizado|Ainda não sincronizado/).first().waitFor();
  await painel.getByRole("button", { name: "Sincronizar tudo agora" }).click();
  await painel.getByText("Save enviado.").first().waitFor();
  // Voltar leva ao menu, no item que abriu o painel; o som também fica nele.
  await page.keyboard.press("Escape");
  await menu.waitFor();
  assert.match(await page.evaluate(() => document.activeElement.textContent), /^Sincronização/);
  await menu.getByRole("button", { name: "Som" }).click();
  await page.getByRole("dialog", { name: "Som" }).getByRole("checkbox", { name: /Música ambiente/ }).waitFor();
  await page.keyboard.press("Escape");
  await menu.getByRole("button", { name: "Sair do app" }).waitFor();
  await page.keyboard.press("F1");
  await page.getByRole("dialog").waitFor({ state: "detached" });
});

teste("sincronização: um jogo da lista abre a página dele", async (page) => {
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap.is-focused");
  await peloMenu(page, "Sincronização");
  const painel = page.getByRole("dialog", { name: "Sincronização" });
  await painel.getByRole("region", { name: "Precisam de atenção" }).getByRole("button", { name: /^Sea of Stars/ }).click();
  await page.locator(".pagina-jogo").getByRole("heading", { name: "Sea of Stars" }).waitFor();
});

teste("menu: no celular a sincronização não rola para os lados", async (page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);
  await page.getByRole("button", { name: /Jogar/ }).first().waitFor();
  await peloMenu(page, "Sincronização");
  await page.getByRole("dialog", { name: "Sincronização" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
});

teste("adicionar jogo: nome vazio bloqueia o envio", async (page) => {
  await page.goto(`${BASE}?cenario=vazio`);
  await page.getByRole("button", { name: "Adicionar jogo" }).first().click();
  await page.getByRole("button", { name: /Escolher pasta do jogo/ }).click();
  await page.getByLabel("Nome do jogo").fill("   ");
  assert.equal(await page.getByRole("button", { name: "Adicionar jogo" }).last().isDisabled(), true);
});

teste("jogar: trava o botão enquanto o jogo roda e não mostra aviso quando dá tudo certo", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await page.getByRole("button", { name: "Jogar" }).first().click();
  await jogoTerminouSemAviso(page);
});

teste("conflito: mostra data e tamanho de cada lado, o usuário escolhe e o jogo segue", async (page) => {
  await page.goto(`${BASE}?cenario=conflito`);
  await page.getByRole("button", { name: "Jogar" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Dois saves diferentes" });
  await dlg.waitFor();
  await dlg.getByText(/4 arquivos · 412 KB/).waitFor();
  await dlg.getByText(/PC-QUARTO/).waitFor();
  await dlg.getByText(/3 arquivos · 389 KB/).waitFor();
  await page.getByRole("button", { name: "Usar o save deste PC" }).click();
  await jogoTerminouSemAviso(page, 2);
});

teste("save que sumiu deste PC: oferece restaurar antes de abrir o jogo", async (page) => {
  await page.goto(`${BASE}?cenario=save-sumiu`);
  await page.getByRole("button", { name: "Jogar" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Save não encontrado neste PC" });
  await dlg.getByText("Nenhum save encontrado").waitFor();
  await dlg.getByRole("button", { name: "Abrir sem o save" }).waitFor();
  await dlg.getByRole("button", { name: "Restaurar e jogar" }).click();
  await jogoTerminouSemAviso(page, 2);
});

teste("configurações: limita as versões guardadas e liga a abertura com o sistema", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Configurações");
  const dlg = page.getByRole("dialog", { name: "Configurações" });
  const limite = dlg.getByLabel("Versões guardadas por jogo");
  assert.equal(await limite.inputValue(), "0", "por padrão, nenhuma versão é apagada");
  await limite.selectOption("20");
  await dlg.getByText("O app vai guardar as 20 versões mais recentes de cada jogo.").waitFor();
  const inicio = dlg.getByLabel("Abrir junto com o sistema, só na bandeja");
  await inicio.click();
  await dlg.getByText("O app vai abrir com o sistema, só com o ícone na bandeja.").waitFor();
  assert.equal(await inicio.isChecked(), true);
  assert.equal(await limite.inputValue(), "20");
});

teste("configurações: mostra os PCs com o tempo somado e o que falta ler", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Configurações");
  await page.getByRole("dialog", { name: "Configurações" }).getByText("Somado de PC-SALA e PC-QUARTO.").waitFor();
  await page.goto(`${BASE}?cenario=perfil-problema`);
  await peloMenu(page, "Configurações");
  await page.getByRole("status").getByText("Ainda não consegui ler os dados de outro PC.").waitFor();
});

teste("nuvem indisponível: avisa e oferece jogar sem sincronizar", async (page) => {
  await page.goto(`${BASE}?cenario=nuvem-indisponivel`);
  await page.getByRole("button", { name: "Jogar" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Não foi possível sincronizar" });
  await dlg.getByText(/não está disponível/).waitFor();
  await dlg.getByRole("button", { name: "Jogar sem sincronizar" }).click();
  await page.getByRole("status").getByText(/não foi sincronizado/).waitFor();
});

teste("adicionar jogo: mostra tamanho dos candidatos, avisa sobre Registro e permite escolher arquivo", async (page) => {
  await page.goto(`${BASE}?cenario=registro`);
  await adicionarJogo(page);
  const dlg = page.getByRole("dialog", { name: "Adicionar jogo" });
  await dlg.getByRole("button", { name: /Escolher pasta do jogo/ }).click();
  await dlg.getByText(/Registro do Windows/).waitFor();
  await dlg.getByText(/10 arquivos · 15 KB/).waitFor();
  await dlg.getByRole("button", { name: /Adicionar arquivo de save/ }).click();
  await dlg.getByText("C:/Exemplo/save.sav").waitFor();
  await page.screenshot({ path: path.join(require("node:os").tmpdir(), "sgs-addgame-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "sem rolagem horizontal no adicionar jogo mobile");
  await page.screenshot({ path: path.join(require("node:os").tmpdir(), "sgs-addgame-mobile.png") });
});

teste("configurações: permite configurar e remover chave do SteamGridDB e abrir pasta de registros", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Configurações");
  const dlg = page.getByRole("dialog", { name: "Configurações" });
  await dlg.getByText("Nenhuma chave do SteamGridDB configurada.").waitFor();
  await dlg.getByText("Configurar chave").click();
  await dlg.getByLabel("Chave de API do SteamGridDB").fill("sgdb-chave-teste");
  await dlg.getByRole("button", { name: "Salvar chave" }).click();
  await dlg.getByText("Chave do SteamGridDB configurada neste PC.").waitFor();
  await page.screenshot({ path: path.join(require("node:os").tmpdir(), "sgs-config-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "sem rolagem horizontal em configurações mobile");
  await page.screenshot({ path: path.join(require("node:os").tmpdir(), "sgs-config-mobile.png") });
  await dlg.getByRole("button", { name: "Remover chave" }).click();
  await dlg.getByText("Nenhuma chave do SteamGridDB configurada.").waitFor();
  await dlg.getByRole("button", { name: "Abrir pasta dos registros" }).click();
});

teste("jogo aberto em outro PC: pede confirmação antes de abrir", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await destacar(page, /^Hollow Knight/);
  await page.getByRole("button", { name: /^Hollow Knight/ }).click();
  await page.getByRole("dialog", { name: "Jogo aberto em outro PC" }).getByText("PC-QUARTO").waitFor();
  await page.getByRole("button", { name: "Abrir mesmo assim" }).click();
  await jogoTerminouSemAviso(page, 2);
});

teste("versões: restaurar pede confirmação e informa onde ficou o backup", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await abrirPagina(page, /^Rogue Legacy/);
  await page.getByRole("button", { name: "Todas as versões" }).click();
  await page.getByRole("button", { name: "Restaurar" }).first().click();
  await page.getByRole("button", { name: "Confirmar" }).click();
  await page.getByText(/foi guardado em/).waitFor();
  await page.getByRole("button", { name: "Abrir backups deste PC" }).click();
  assert.equal(await page.getByRole("alert").count(), 0);
});

teste("versões: mostra detalhes, guarda com nome e filtra as guardadas", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=jogos`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("h");
  const dlg = page.getByRole("dialog", { name: /^Versões de/ });
  const itens = dlg.locator(".item-versao");
  await itens.first().getByText(/4 arquivos · 412 KB · 11 h 23 min de jogo · igual ao save deste PC/).waitFor();
  assert.equal(await itens.count(), 20);
  await dlg.getByRole("button", { name: "Mostrar mais 17" }).click();
  assert.equal(await itens.count(), 37);
  // Pelo controle: o foco entra no campo e volta para a mesma versão.
  await itens.nth(2).getByRole("button", { name: "Guardar" }).focus();
  await apertar(0);
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Nome da versão (opcional)");
  await dlg.getByLabel("Nome da versão (opcional)").fill("  Início da torre ");
  await dlg.getByRole("button", { name: "Salvar" }).click();
  await itens.nth(2).getByText("Início da torre", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.closest(".item-versao")?.dataset.versao), "1793900000_PC-QUARTO");
  await dlg.getByRole("button", { name: "Só guardadas (2)" }).click();
  assert.equal(await itens.count(), 2);
  for (const _ of [0, 1]) {
    await itens.first().getByRole("button", { name: "Editar" }).click();
    await dlg.getByRole("button", { name: "Deixar de guardar" }).click();
    await dlg.getByRole("button", { name: "Deixar de guardar" }).waitFor({ state: "detached" });
  }
  // Sem nenhuma guardada, a lista completa volta sozinha.
  await page.waitForFunction(() => document.querySelectorAll(".item-versao").length === 37);
});

teste("listas: abrem com o mouse, e as setas, Enter e Esc são delas", async (page) => {
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("2");
  const ordem = page.locator("select[data-libtab='ordem']");
  const aberta = (sim) => page.waitForFunction((s) => document.querySelector("select[data-libtab='ordem']").matches(":open") === s, sim);
  await ordem.click();
  await aberta(true);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await aberta(false);
  assert.equal(await ordem.locator("option:checked").innerText(), "Instalados recentemente");
  await ordem.click();
  await aberta(true);
  await page.keyboard.press("Escape");
  await aberta(false);
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  // Nenhuma opção corta o texto nem a seta, da janela estreita à larga.
  for (const width of [390, 700, 1000, 1440]) {
    await page.setViewportSize({ width, height: 810 });
    const cortadas = await page.evaluate(() =>
      [...document.querySelectorAll(".lib select")].flatMap((s) => {
        const antes = s.selectedIndex;
        const ruins = [...s.options].filter((o) => ((s.selectedIndex = o.index), s.scrollWidth > s.clientWidth)).map((o) => o.text);
        s.selectedIndex = antes;
        return ruins;
      }),
    );
    assert.deepEqual(cortadas, [], `Opções cortadas em ${width}px`);
  }
});

teste("conquistas: mostra o progresso, filtra e revela as ocultas", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await destacar(page, /^Rogue Legacy./);
  await page.getByRole("button", { name: /^Conquistas do jogo/ }).click();
  const tela = page.locator(".conquistas-jogo");
  await tela.getByRole("heading", { name: "Conquistas de Rogue Legacy" }).waitFor();
  await tela.getByText("2 de 3 conquistas · 66%").waitFor();
  await tela.getByRole("tab", { name: /^Bloqueadas/ }).click();
  await tela.getByRole("button", { name: /Conquista oculta/ }).focus();
  await page.keyboard.press("Enter");
  await tela.locator(".conquista:focus", { hasText: "Segredo da família" }).waitFor();
  await tela.getByRole("combobox", { name: "Raridade" }).selectOption("Common");
  await tela.getByRole("button", { name: "Limpar filtros" }).click();
  assert.equal(await tela.locator(".conquista").count(), 3);
  await page.keyboard.press("Escape");
  await page.locator(".shelf").waitFor();
});

teste("conquistas: o controle percorre a lista, troca o filtro e volta para onde estava", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=preview`);
  await page.locator(".cartao-trofeus, .btn-trofeus").first().waitFor({ state: "attached" });
  await apertar(4);
  await page.getByText("170 desbloqueadas").waitFor();
  await page.locator(".ultima.is-focused").waitFor();
  // Uma das últimas abre a lista do jogo já nela, mesmo quando não é a primeira da ordem.
  const recente = page.locator(".ultima", { hasText: "Animal Well" });
  const nome = await recente.locator("strong").innerText();
  await recente.focus();
  await apertar(0);
  await page.locator(".conquistas-jogo .conquista.is-focused", { hasText: nome }).waitFor();
  await apertar(1);
  await page.locator(".jogo-trofeu", { hasText: "Celeste" }).focus();
  await apertar(0);
  const tela = page.locator(".conquistas-jogo");
  await tela.locator("li:first-child .conquista.is-focused").waitFor();
  for (let i = 0; i < 8; i++) await apertar(13);
  await page.waitForFunction(() => {
    const [lista, item] = [document.querySelector(".conquistas-lista"), document.querySelector(".conquista.is-focused")];
    const [l, r] = [lista.getBoundingClientRect(), item.getBoundingClientRect()];
    return lista.scrollTop > 0 && r.top >= l.top && r.bottom <= l.bottom;
  });
  await apertar(7);
  await tela.getByRole("tab", { name: /^Desbloqueadas/, selected: true }).waitFor();
  assert.equal(await tela.locator(".conquista").count(), 23);
  await tela.locator("li:first-child .conquista.is-focused").waitFor();
  await apertar(1);
  await page.locator(".jogo-trofeu.is-focused", { hasText: "Celeste" }).waitFor();
  // Pela página do jogo, a lista volta para ela, e não para a aba.
  await apertar(3);
  await page.locator(".pagina-jogo").getByRole("button", { name: "Ver todas" }).click();
  await tela.waitFor();
  await apertar(1);
  await page.locator(".pagina-jogo").waitFor();
  await apertar(1);
  await page.locator(".trofeus").waitFor();
});

teste("meu progresso: mostra marcos e o resumo do progresso", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await page.getByRole("button", { name: "Conquistas", exact: true }).click();
  await page.getByRole("button", { name: "Meu progresso" }).click();
  const dlg = page.getByRole("dialog", { name: "Meu progresso" });
  await dlg.getByRole("heading", { name: /^\d+ de 12 marcos$/ }).waitFor();
  await dlg.getByText("Ritmo constante").waitFor();
  await dlg.getByText("Jogos completos").waitFor();
});

teste("configurações: sem chave, usa a conta da Steam deste PC e permite trocar", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Configurações");
  const dlg = page.getByRole("dialog", { name: "Configurações" });
  const steam = dlg.locator("fieldset", { hasText: "Conquistas da Steam" });
  await steam.getByText("Conta da Steam encontrada (SteamID 76561198000000000).").waitFor();
  assert.equal(await steam.getByLabel(/chave/i).count(), 0, "Conquistas da Steam não pede nenhuma chave");
  await steam.getByText("Usar outra conta").click();
  const usar = dlg.getByRole("button", { name: "Usar esta conta" });
  await dlg.getByLabel("SteamID64").fill("123");
  assert.equal(await usar.isDisabled(), true, "SteamID incompleto não é aceito");
  await dlg.getByLabel("SteamID64").fill("76561198263490373");
  await usar.click();
  await dlg.getByText("Conta da Steam encontrada (SteamID 76561198263490373).").waitFor();
  await dlg.getByRole("button", { name: "Usar a conta deste PC" }).click();
  await dlg.getByText("Conta da Steam encontrada (SteamID 76561198000000000).").waitFor();
});

teste("tema: troca para o claro e a escolha fica guardada", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Configurações");
  const dlg = page.getByRole("dialog", { name: "Configurações" });
  const aparencia = dlg.getByLabel("Aparência");
  await aparencia.selectOption({ label: "Claro" });
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--sgs-bg").trim() === "#f5f3fc");
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(245, 243, 252)");
  await page.waitForFunction(() => localStorage.getItem("sgs.mock.tema") === "claro");

  await page.reload();
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--sgs-bg").trim() === "#f5f3fc");

  await peloMenu(page, "Configurações");
  await page.getByRole("dialog", { name: "Configurações" }).getByLabel("Aparência").selectOption({ label: "Escuro (padrão)" });
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue("--sgs-bg") === "");
});

teste("remover: confirma, o jogo some e os saves não são apagados", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await destacar(page, /^Rogue Legacy./);
  await page.getByRole("button", { name: "Detalhes" }).click();
  await page.getByRole("button", { name: "Remover da biblioteca" }).click();
  await page.getByText(/Nada é apagado/).waitFor();
  await page.getByRole("button", { name: "Remover" }).last().click();
  await page.getByText(/continuam onde estavam/).waitFor();
  await page.getByRole("heading", { name: "Rogue Legacy" }).waitFor({ state: "detached" });
});

teste("som: desligar e mudar o volume fica guardado depois de recarregar", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Configurações");
  const musica = page.getByRole("checkbox", { name: "Música ambiente" });
  assert.equal(await musica.isChecked(), true, "música ligada por padrão, em volume baixo");
  await musica.uncheck();
  // Com a música desligada, os botões de volume dela ficam desativados.
  assert.equal(await page.getByRole("button", { name: "Aumentar volume da música ambiente" }).isDisabled(), true);
  await page.getByRole("button", { name: "Aumentar volume dos sons da interface" }).click();
  const salvo = await page.evaluate(() => JSON.parse(localStorage.getItem("sgs.som")));
  assert.equal(salvo.fundo, false);
  assert.ok(salvo.volEfeitos > 0.3 && salvo.volEfeitos < 0.4, `volume dos efeitos: ${salvo.volEfeitos}`);
  await page.reload();
  await peloMenu(page, "Configurações");
  assert.equal(await page.getByRole("checkbox", { name: "Música ambiente" }).isChecked(), false);
});

teste("música: toca depois do primeiro clique e silencia ao ser desligada", async (page) => {
  // Mede o que chega à saída de áudio, sem depender de alto-falante.
  // A música e os efeitos têm contextos separados: há um medidor em cada um, e vale o mais alto.
  await page.addInitScript(() => {
    const medidores = new Map();
    const conectar = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destino, ...resto) {
      // Os trechos da música são calculados em contextos sem saída de áudio, que não contam.
      if (destino instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        if (!medidores.has(this.context)) medidores.set(this.context, new AnalyserNode(this.context, { fftSize: 4096 }));
        conectar.call(this, medidores.get(this.context));
      }
      return conectar.call(this, destino, ...resto);
    };
    window.__pico = () => {
      let pico = 0;
      for (const medidor of medidores.values()) {
        const d = new Float32Array(4096);
        medidor.getFloatTimeDomainData(d);
        pico = d.reduce((m, x) => Math.max(m, Math.abs(x)), pico);
      }
      return pico;
    };
  });
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Configurações");
  await page.waitForFunction(() => window.__pico() > 0.01);
  await page.getByRole("checkbox", { name: "Sons da interface" }).uncheck();
  await page.getByRole("checkbox", { name: "Música ambiente" }).uncheck();
  await page.waitForFunction(() => window.__pico() < 0.0001);
  await page.getByRole("checkbox", { name: "Música ambiente" }).check();
  await page.waitForFunction(() => window.__pico() > 0.01);
});

teste("música: toca trechos prontos, sem emendas, e com um acorde inteiro de folga", async (page) => {
  await page.goto(`${BASE}?cenario=vazio`);
  const r = await page.evaluate(async () => {
    const { Musica, DURACAO_ACORDE } = await import("/src/musica.ts");
    const ctx = new AudioContext({ sampleRate: 24000 });
    const trechos = [];
    let aoVivo = 0;
    const criar = ctx.createOscillator.bind(ctx);
    ctx.createOscillator = () => (aoVivo++, criar());
    const fonte = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
      const f = fonte();
      const iniciar = f.start.bind(f);
      f.start = (t) => { if (t !== undefined) trechos.push({ t, agora: ctx.currentTime, dur: f.buffer.duration }); iniciar(t); };
      return f;
    };
    const mudo = new GainNode(ctx, { gain: 0 });
    mudo.connect(ctx.destination);
    const musica = new Musica(ctx, mudo);
    const fixos = aoVivo;
    musica.tocar();
    while (trechos.length < 2) await new Promise((ok) => setTimeout(ok, 50));
    musica.parar();
    await ctx.close();
    return { trechos, notasAoVivo: aoVivo - fixos, DURACAO_ACORDE };
  });
  const [a, b] = r.trechos;
  assert.equal(r.notasAoVivo, 0, "nenhuma nota é sintetizada em tempo real");
  assert.ok(Math.abs(b.t - a.t - r.DURACAO_ACORDE) < 1e-6, "um trecho começa onde o anterior termina");
  assert.ok(b.t - b.agora > 3, `o trecho seguinte fica pronto com folga: ${b.t - b.agora}`);
  assert.ok(a.dur > r.DURACAO_ACORDE, "a cauda se mistura ao trecho seguinte");
});

teste("teclado: Esc fecha o diálogo e devolve o foco ao botão de origem", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await page.getByRole("button", { name: "Abrir menu" }).focus();
  await page.keyboard.press("Enter");
  const item = page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Configurações" });
  await item.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog", { name: "Configurações" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Abrir menu");
});

teste("teclado: setas movem o foco entre os botões", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await page.waitForSelector(".cap");
  const antes = await page.evaluate(() => document.activeElement?.textContent);
  await page.keyboard.press("ArrowRight");
  const depois = await page.evaluate(() => document.activeElement?.textContent);
  assert.notEqual(antes, depois);
});

teste("plataformas: Z e X andam pelas abas no Início e na Biblioteca", async (page) => {
  await page.goto(`${BASE}?cenario=plataformas`);
  await page.waitForSelector(".cap.is-focused");
  const aba = page.getByRole("tab", { selected: true });
  const nomes = () => page.locator(".cap[data-game]").evaluateAll((l) => l.map((e) => e.getAttribute("aria-label").split(".")[0]));
  assert.match(await aba.textContent(), /^Todos/);
  await page.keyboard.press("x");
  await page.getByRole("tab", { name: /^Steam/, selected: true }).waitFor();
  assert.deepEqual(await nomes(), ["Hades"]);
  await page.getByRole("heading", { name: "Hades" }).waitFor();
  await page.locator(".hero [data-origem=steam]").getByText("Steam").waitFor();
  await page.keyboard.press("x");
  assert.deepEqual(await nomes(), ["Control"]);
  await page.locator(".hero [data-origem=epic]").getByText("Epic Games").waitFor();
  // A escolha continua na Biblioteca, e Esc volta ao Início.
  await page.keyboard.press("l");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  assert.deepEqual(await page.locator(".card-name").allTextContents(), ["Control"]);
  await page.keyboard.press("z");
  await page.keyboard.press("z");
  await page.getByRole("tab", { name: /^Todos/, selected: true }).waitFor();
  assert.equal(await page.locator(".card").count(), 6);
  await page.keyboard.press("Escape");
  await page.locator(".shelf").waitFor();
});

teste("plataformas: LT e RT andam pelas abas e dão a volta", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=plataformas`);
  await page.waitForSelector(".cap.is-focused");
  await apertar(6);
  await page.getByRole("tab", { name: /^Pasta/, selected: true }).waitFor();
  assert.equal(await page.locator(".cap[data-game]").count(), 4);
  // Com o gatilho preso, a ação se repete; por isso, só vale uma troca a cada 250 ms.
  await page.waitForTimeout(260);
  await apertar(7);
  await page.getByRole("tab", { name: /^Todos/, selected: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.matches(".cap[aria-current]")), true, "o foco fica no jogo destacado");
});

teste("telas: Q e E, os números e LB e RB alternam entre Início, Biblioteca e Conquistas", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap.is-focused");
  const naTela = (nome) => page.locator(".aba-tela[aria-current=page]").getByText(nome, { exact: true }).waitFor();
  await page.keyboard.press("e");
  await naTela("Biblioteca");
  await page.keyboard.press("e");
  await naTela("Conquistas");
  await page.keyboard.press("e");
  await naTela("Início");
  await page.keyboard.press("q");
  await naTela("Conquistas");
  await page.keyboard.press("2");
  await naTela("Biblioteca");
  // Digitando na busca, as letras não trocam de tela.
  await page.getByLabel("Buscar jogo pelo nome").fill("");
  await page.getByLabel("Buscar jogo pelo nome").pressSequentially("qe12");
  assert.equal(await page.getByLabel("Buscar jogo pelo nome").inputValue(), "qe12");
  await naTela("Biblioteca");
  await page.getByLabel("Buscar jogo pelo nome").fill("");
  await page.keyboard.press("Control+Shift+Tab");
  await naTela("Início");
  await apertar(5);
  await naTela("Biblioteca");
  await apertar(4);
  await naTela("Início");
  // Num diálogo, os botões não trocam a tela atrás dele.
  await page.keyboard.press("F1");
  await page.getByRole("dialog", { name: "Menu" }).waitFor();
  await page.keyboard.press("e");
  await naTela("Início");
});

teste("controle: um quadro lento não transforma um toque em dois", async (page) => {
  await comControle(page);
  await page.goto(`${BASE}?cenario=plataformas`);
  await page.waitForSelector(".cap.is-focused");
  await page.evaluate(async () => {
    await window.__botao(7, true);
    for (const fim = performance.now() + 500; performance.now() < fim; );
    await window.__botao(7, true);
    await window.__botao(7, false);
  });
  assert.match(await page.getByRole("tab", { selected: true }).textContent(), /^Steam/);
});

teste("plataformas: com uma origem só, as abas não aparecem", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await page.locator(".hero [data-origem=pasta]").waitFor();
  assert.equal(await page.getByRole("tab").count(), 0);
});

teste("início: passar o mouse não troca o jogo; o primeiro clique escolhe e o segundo joga", async (page) => {
  await page.goto(`${BASE}?cenario=preview`);
  const capa = page.locator(".shelf").getByRole("button", { name: /^Celeste/ });
  await capa.hover();
  await page.waitForTimeout(300);
  assert.equal(await page.getByRole("heading", { name: "Animal Well" }).count(), 1);
  await capa.click();
  await page.getByRole("heading", { name: "Celeste" }).waitFor();
  assert.equal(await page.evaluate(() => window.__partidas), 0, "o primeiro clique não abre o jogo");
  await capa.click();
  await jogoTerminouSemAviso(page);
});

teste("página do jogo: restaura um ponto da linha do tempo e volta para onde estava", async (page) => {
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("l");
  await page.waitForSelector(".card.is-focused");
  await page.locator(".card", { hasText: "Hades" }).focus();
  await page.keyboard.press("o");
  await page.locator(".pagina-jogo").getByRole("heading", { name: "Hades" }).waitFor();
  await page.locator(".ponto").first().getByText("Save deste PC").waitFor();
  assert.equal(await page.locator(".ponto").count(), 5);
  await page.locator(".ponto").nth(1).click();
  const dlg = page.getByRole("dialog", { name: /^Versões de/ });
  await dlg.getByRole("button", { name: "Confirmar" }).click();
  await dlg.getByText(/foi guardado em/).waitFor();
  await page.keyboard.press("Escape");
  await dlg.waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent.includes("Hades"));
});

teste("conquistas: a tela soma os jogos, leva ao jogo e não inventa progresso da Epic", async (page) => {
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("c");
  await page.getByText("170 desbloqueadas").waitFor();
  assert.equal(await page.locator(".jogo-trofeu").filter({ hasText: "Epic Games" }).count(), 0);
  await page.getByText(/ainda não consegue ler o progresso dos jogos da Epic Games/).waitFor();
  await page.locator(".jogo-trofeu").filter({ hasText: "Celeste" }).click();
  await page.getByRole("heading", { name: "Conquistas de Celeste" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /^Completos/ }).click();
  assert.deepEqual(await page.locator(".jogo-trofeu .card-name").allTextContents(), ["Hollow Knight"]);
});

teste("sobre: mostra a versão e procura atualização", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Configurações");
  await page.getByRole("dialog", { name: "Configurações" }).getByRole("button", { name: "Sobre" }).click();
  const dlg = page.getByRole("dialog", { name: "Sobre" });
  await dlg.getByText(/Versão 2.10.1/).waitFor();
  await dlg.getByText("Você está na versão mais recente.").waitFor();
  await dlg.getByRole("button", { name: "Abrir pasta dos registros" }).click();
  assert.equal(await dlg.getByRole("alert").count(), 0);
});

teste("layout: sem rolagem horizontal no celular, com nomes longos", async (page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}?cenario=jogos`);
  await page.waitForSelector(".cap");
  const [larg, vis] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.ok(larg <= vis, `rolagem horizontal: ${larg} > ${vis}`);
});

teste("parada: cancelar mantém o jogo e força exige confirmação", async (page) => {
  await page.goto(`${BASE}?cenario=parada`);
  await page.getByRole("button", { name: "Jogar" }).first().click();
  const parar = page.getByRole("button", { name: "Parar jogo" });
  await parar.click();
  let dlg = page.getByRole("dialog", { name: /^Parar / });
  await dlg.getByText(/pode corromper ou perder o save/).waitFor();
  await page.screenshot({ path: path.join(require("node:os").tmpdir(), "sgs-parada-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(require("node:os").tmpdir(), "sgs-parada-mobile.png") });
  const dimensoes = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(dimensoes[0] <= dimensoes[1], `rolagem horizontal: ${dimensoes}`);
  await dlg.getByRole("button", { name: "Continuar aguardando" }).click();
  await dlg.waitFor({ state: "detached" });
  assert.equal(await parar.isVisible(), true);
  assert.equal(await parar.evaluate((el) => el === document.activeElement), true, "o foco deve voltar ao botão Parar");
  await parar.click();
  dlg = page.getByRole("dialog", { name: /^Parar / });
  await dlg.getByRole("button", { name: "Forçar fechamento" }).click();
  await dlg.getByRole("button", { name: "Entendi" }).click();
  await page.getByRole("button", { name: "Jogar" }).first().waitFor();
});

teste("sincronização: lista avisos e volta ao jogo aberto", async (page) => {
  await page.goto(`${BASE}?cenario=parada`);
  await page.getByRole("button", { name: "Jogar" }).first().click();
  await page.getByRole("button", { name: "Parar jogo" }).waitFor();
  await page.keyboard.press("F1");
  // Com um jogo aberto, sair do app interromperia o envio do save.
  assert.equal(await page.getByRole("button", { name: "Sair do app" }).isDisabled(), true);
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Sincronização" }).click();
  const dialogo = page.getByRole("dialog", { name: "Sincronização" });
  await dialogo.getByText(/O save deste PC e o da pasta de sincronização mudaram/).waitFor();
  await dialogo.getByRole("button", { name: "Voltar ao jogo" }).click();
  await dialogo.waitFor({ state: "detached" });
});

teste("save não enviado: avisa, leva ao jogo e envia sem abrir", async (page) => {
  await page.goto(`${BASE}?cenario=pendente`);
  await page.getByRole("button", { name: "2 jogos precisam de atenção" }).click();
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  assert.equal(await page.getByRole("combobox", { name: "Estado" }).inputValue(), "atencao");
  assert.equal(await page.locator(".card").count(), 2);
  await page.keyboard.press("Escape");
  await destacar(page, /^Rogue Legacy/);
  await page.locator(".hero").getByText("Save não enviado").waitFor();
  await page.getByRole("button", { name: "Enviar agora" }).click();
  await page.getByText("Rogue Legacy: Save enviado.").waitFor();
  await page.getByRole("button", { name: "1 jogo precisa de atenção" }).waitFor();
});

teste("jogar sem sincronizar deixa o jogo marcado depois que o aviso some", async (page) => {
  await page.goto(`${BASE}?cenario=nuvem-indisponivel`);
  await destacar(page, /^Rogue Legacy/);
  await page.locator(".hero").getByText("Sincronizado", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Jogar" }).first().click();
  await page.getByRole("button", { name: "Jogar sem sincronizar" }).click();
  await page.getByRole("button", { name: /^Rogue Legacy. Save não enviado/ }).waitFor();
});

teste("janela estreita: todas as telas têm área de toque de 40 px ou mais e não rolam para os lados", async (page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}?cenario=preview`);
  const conferir = async (tela) => {
    const r = await page.evaluate(() => ({
      baixos: [...document.querySelectorAll("button, select, input")].filter((b) => b.offsetWidth > 0 && b.offsetHeight < 40).map((b) => b.textContent),
      sobra: document.documentElement.scrollWidth - innerWidth,
    }));
    assert.deepEqual(r, { baixos: [], sobra: 0 }, tela);
  };
  await page.waitForSelector(".cap");
  await conferir("início");
  await page.getByRole("button", { name: "Detalhes" }).click();
  await page.locator(".ponto").first().waitFor();
  await conferir("página do jogo");
  await page.getByRole("button", { name: "Biblioteca", exact: true }).click();
  await page.locator(".card").first().waitFor();
  await conferir("biblioteca");
  await page.getByRole("button", { name: "Conquistas", exact: true }).click();
  await page.locator(".jogo-trofeu").first().waitFor();
  await conferir("conquistas");
  await page.locator(".jogo-trofeu").first().click();
  await page.locator(".conquista").first().waitFor();
  await conferir("conquistas do jogo");
  await peloMenu(page, "Sincronização");
  await page.getByRole("dialog", { name: "Sincronização" }).waitFor();
  await conferir("sincronização");
});

teste("tema: o menu alterna entre claro e escuro", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await peloMenu(page, "Mudar para o tema claro");
  await page.waitForFunction(() => localStorage.getItem("sgs.mock.tema") === "claro");
  await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(245, 243, 252)");
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Mudar para o tema escuro" }).waitFor();
  await page.keyboard.press("Escape");
  await peloMenu(page, "Configurações");
  assert.equal(await page.getByLabel("Aparência").inputValue(), "claro", "as Configurações acompanham o menu");
});

teste("som: cada efeito tem volume seguro, sem estourar nem ficar mudo", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  const medidas = await page.evaluate(async () => {
    const { EFEITOS, agendar, montarMesa } = await import("/src/som.ts");
    const saida = {};
    for (const nome of Object.keys(EFEITOS)) {
      const ctx = new OfflineAudioContext(2, 44100 * 2, 44100);
      agendar(ctx, montarMesa(ctx, ctx.destination), nome, 0);
      const dados = (await ctx.startRendering()).getChannelData(0);
      saida[nome] = { pico: dados.reduce((m, v) => Math.max(m, Math.abs(v)), 0), fim: dados.slice(-4410).reduce((m, v) => Math.max(m, Math.abs(v)), 0) };
    }
    return saida;
  });
  for (const [nome, m] of Object.entries(medidas)) {
    assert.ok(m.pico > 0.02 && m.pico < 0.95, `${nome}: pico ${m.pico}`);
    assert.ok(m.fim < 0.005, `${nome}: ainda soa depois de 1,9 s (${m.fim})`);
  }
});

teste("Wails usa estado real e encaminha diálogos, eventos e jogos", async (page) => {
  await page.addInitScript(() => { window._wails = { environment: { OS: "windows", Arch: "amd64", Debug: true } }; });
  const chamadas = [];
  let testePonte = false;
  await page.route("**/wails/runtime", async (route) => {
    const chamada = route.request().postDataJSON();
    if (testePonte) chamadas.push(chamada);
    const metodo = chamada.args?.methodName;
    const resposta = metodo === "main.App.Estado" ? { pasta_sync: null, nome_pc: "PC", catalogo_pronto: false, operacoes_interrompidas: [], steam_configurada: false, steam_id: null, steamgriddb_configurada: false }
      : metodo === "main.App.Sobre" ? { nome: "Sync Game Save", versao: "2.10.1", build: "abc1234 (2026-11-14)" }
      : metodo === "main.App.AdicionarJogo" ? 42
      : metodo === "main.App.VerificarAtualizacao" ? { versao: "2.10.2", atual: "2.10.1", notas: null }
      : metodo === "main.App.ListarJogos" ? (testePonte ? [{ id: 42, name: "Jogo", save_paths: [] }] : [])
      : chamada.object === 0 ? "2.10.1" : "C:/Jogos/Teste";
    await route.fulfill({ json: resposta });
  });
  await page.goto(`${BASE}?cenario=jogos`);
  await page.getByRole("heading", { name: "Vamos guardar seus saves com segurança" }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "Rogue Legacy" }).count(), 0);
  // Os pedidos da própria abertura precisam terminar antes de a contagem começar.
  await page.waitForLoadState("networkidle");
  testePonte = true;
  const resultado = await page.evaluate(async () => {
    const ponte = await import("/src/api.ts");
    const eventos = [];
    const cancelar = await ponte.aoMudarEstadoDoJogo((id, estado) => eventos.push([id, estado]));
    window._wails.dispatchWailsEvent({ name: "jogo-estado", data: { id: 7, estado: "jogando" } });
    cancelar();
    window._wails.dispatchWailsEvent({ name: "jogo-estado", data: { id: 7, estado: "salvando" } });
    const atualizacao = await ponte.verificarAtualizacao();
    const jogo = { name: "Jogo", exe: "jogo.exe", install_dir: null, catalog_id: null, save_paths: [] };
    const id = await ponte.api.adicionarJogo(jogo);
    const jogos = await ponte.api.listarJogos();
    return { eventos, pasta: await ponte.escolherPasta("Escolher pasta"), sobre: await ponte.api.sobre(), atualizacao, id, jogos };
  });
  assert.deepEqual(resultado.eventos, [[7, "jogando"]]);
  assert.equal(resultado.pasta, "C:/Jogos/Teste");
  assert.deepEqual(resultado.atualizacao, { versao: "2.10.2", atual: "2.10.1", notas: null });
  assert.deepEqual(resultado.sobre, { nome: "Sync Game Save", versao: "2.10.1", build: "abc1234 (2026-11-14)" });
  assert.equal(resultado.id, 42);
  assert.equal(resultado.jogos[0].name, "Jogo");
  assert.equal(chamadas.length, 5);
  assert.equal(chamadas[0].args.methodName, "main.App.VerificarAtualizacao");
  assert.equal(chamadas[1].args.methodName, "main.App.AdicionarJogo");
  assert.equal(chamadas[1].args.args[0].exe, "jogo.exe");
  assert.equal(chamadas[2].args.methodName, "main.App.ListarJogos");
  assert.equal(chamadas[3].args.CanChooseDirectories, true);
  assert.equal(chamadas[3].args.CanChooseFiles, false);
  assert.equal(chamadas[4].args.methodName, "main.App.Sobre");
});
(async () => {
  const servidor = await subirServidor();
  const browser = await chromium.launch();
  // Aquecimento inicial: no Windows, a primeira transformação de módulos e fontes do Vite pode passar de 10 s.
  {
    const ctxWarm = await browser.newContext();
    const pWarm = await ctxWarm.newPage();
    await pWarm.route("https://cdn.cloudflare.steamstatic.com/**", (route) => route.abort());
    await pWarm.goto(BASE, { timeout: 60000 });
    await pWarm.waitForSelector(".cap", { timeout: 30000 });
    await ctxWarm.close();
  }
  let falhas = 0;
  const fila = testes.filter(([nome]) => !process.env.E2E_FILTRO || nome.includes(process.env.E2E_FILTRO));
  // Dois por vez, cada um no seu contexto: mais que isso disputa a máquina e deixa os testes instáveis.
  const trabalhar = async () => {
    for (let item = fila.shift(); item; item = fila.shift()) {
      const [nome, fn] = item;
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      await ctx.addInitScript(contarPartidas);
      const page = await ctx.newPage();
      await page.route("https://cdn.cloudflare.steamstatic.com/**", (route) => route.abort());
      page.setDefaultTimeout(6000);
      const erros = [];
      page.on("pageerror", (e) => erros.push(String(e)));
      try {
        await fn(page);
        assert.equal(erros.length, 0, `erros na página: ${erros.join(" | ")}`);
        console.log(`ok   ${nome}`);
      } catch (e) {
        falhas++;
        console.log(`FALHOU ${nome}\n     ${e.stack ?? e}`);
      }
      await ctx.close();
    }
  };
  await Promise.all([trabalhar(), trabalhar()]);
  await browser.close();
  servidor?.kill();
  if (servidor) spawn("taskkill", ["/F", "/T", "/PID", String(servidor.pid)], { stdio: "ignore", windowsHide: true });
  console.log(falhas ? `\n${falhas} teste(s) falharam` : `\n${testes.length} testes passaram`);
  process.exit(falhas ? 1 : 0);
})();
teste("descobrir save: compara as pastas depois do jogo e marca a sugestão", async (page) => {
  await page.goto(`${BASE}?cenario=vazio`);
  await page.getByRole("button", { name: "Adicionar jogo" }).first().click();
  await page.getByRole("button", { name: /Escolher pasta do jogo/ }).click();
  await page.getByText("Reconheci este jogo").waitFor();
  const dlg = page.getByRole("dialog", { name: "Adicionar jogo" });
  await dlg.getByRole("button", { name: /Descobrir onde o jogo salva/ }).click();
  const opcao = dlg.locator("label.opcao", { hasText: "Rogue Legacy/Saves" });
  await opcao.waitFor();
  assert.equal(await opcao.locator("input").isChecked(), true, "o candidato mais provável vem marcado para o usuário confirmar");
  // Confirmar é manual: nada entra na biblioteca sem o clique em Adicionar.
  await dlg.getByRole("button", { name: "Adicionar jogo", exact: true }).click();
  await page.getByRole("heading", { name: "Rogue Legacy" }).waitFor();
});

teste("descobrir save: sem mudanças avisa com o que fazer e mantém o formulário", async (page) => {
  await page.goto(`${BASE}?cenario=sem-descoberta`);
  await adicionarJogo(page);
  await page.getByRole("button", { name: /Escolher pasta do jogo/ }).click();
  await page.getByText("Reconheci este jogo").waitFor();
  const dlg = page.getByRole("dialog", { name: "Adicionar jogo" });
  await dlg.getByRole("button", { name: /Descobrir onde o jogo salva/ }).click();
  await dlg.getByText(/Nenhum arquivo mudou/).waitFor();
  assert.equal(await dlg.getByRole("button", { name: "Adicionar jogo", exact: true }).isEnabled(), true, "o formulário continua completo");
  await dlg.getByLabel("Nome do jogo").fill("Nome preservado");
  assert.equal(await dlg.getByLabel("Nome do jogo").inputValue(), "Nome preservado");
});

teste("descobrir save: cancelar durante o jogo devolve o formulário", async (page) => {
  await page.goto(`${BASE}?cenario=descoberta-enrolada`);
  await adicionarJogo(page);
  await page.getByRole("button", { name: /Escolher pasta do jogo/ }).click();
  await page.getByText("Reconheci este jogo").waitFor();
  const dlg = page.getByRole("dialog", { name: "Adicionar jogo" });
  await dlg.getByRole("button", { name: /Descobrir onde o jogo salva/ }).click();
  await dlg.getByRole("status").getByRole("button", { name: "Cancelar descoberta" }).click();
  await dlg.getByRole("button", { name: /Descobrir onde o jogo salva/ }).waitFor();
  assert.equal(await dlg.getByRole("button", { name: "Adicionar jogo", exact: true }).isEnabled(), true, "o formulário volta a funcionar após cancelar");
});

teste("adicionar jogo aceita selecionar diretamente o executavel", async (page) => {
  await page.goto(`${BASE}?cenario=vazio`);
  await page.getByRole("button", { name: "Adicionar jogo" }).first().click();
  await page.getByRole("dialog", { name: "Adicionar jogo" }).getByRole("button", { name: /Escolher execut/ }).click();
  await page.getByRole("textbox", { name: "Nome do jogo" }).waitFor();
  await page.getByRole("textbox", { name: "Nome do jogo" }).fill("Rogue Legacy");
  await page.getByRole("dialog", { name: "Adicionar jogo" }).getByRole("button", { name: "Adicionar jogo", exact: true }).click();
  await page.getByRole("button", { name: /^Rogue Legacy/ }).waitFor();
});
teste("biblioteca: busca acha mesmo com acento e filtro sem resultado limpa", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("l");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  assert.equal(await page.locator(".card").count(), 4);
  await page.getByLabel("Buscar jogo pelo nome").fill("céleste");
  assert.equal(await page.locator(".card").count(), 1, "a busca sem acento acha o jogo");
  await page.getByRole("combobox", { name: "Estado" }).selectOption({ label: "Sincronizados" });
  await page.getByRole("heading", { name: "Nenhum jogo com estes filtros" }).waitFor();
  assert.ok(await page.getByRole("button", { name: "Limpar filtros" }).isVisible());
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  assert.equal(await page.locator(".card").count(), 4, "limpar filtros devolve todos os jogos");
  assert.equal(await page.getByLabel("Buscar jogo pelo nome").inputValue(), "");
  await page.getByText("4 jogos", { exact: true }).waitFor();
});

teste("biblioteca: plataforma combina com busca e estado e persiste ao voltar", async (page) => {
  await page.goto(`${BASE}?cenario=plataformas`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("l");
  const plataforma = (nome) => page.getByRole("tab", { name: nome });
  const nomes = page.locator(".card-name");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  await page.keyboard.press("f");
  const lista = page.getByRole("dialog", { name: "Ordenar por" });
  await lista.waitFor();
  await page.keyboard.press("Escape");
  await lista.waitFor({ state: "detached" });
  await plataforma(/^Steam/).click();
  assert.deepEqual(await nomes.allTextContents(), ["Hades"]);
  await page.keyboard.press("Escape");
  await page.locator(".shelf").waitFor();
  await page.keyboard.press("l");
  assert.equal(await plataforma(/^Steam/).getAttribute("aria-selected"), "true");
  await plataforma(/^Epic Games/).click();
  assert.deepEqual(await nomes.allTextContents(), ["Control"]);
  await plataforma(/^Pasta/).click();
  await page.getByText("4 de 6 jogos").waitFor();
  await page.getByRole("combobox", { name: "Estado" }).selectOption({ label: "Precisam de atenção" });
  assert.deepEqual(await nomes.allTextContents(), ["Celeste"]);
  await page.getByLabel("Buscar jogo pelo nome").fill("Hades");
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  assert.equal(await plataforma(/^Todos/).getAttribute("aria-selected"), "true");
  assert.equal(await nomes.count(), 6);
});

teste("biblioteca: filtros contam, ordena e devolve os filtros ao voltar", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("l");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  await page.getByRole("combobox", { name: "Estado" }).selectOption({ label: "Precisam de atenção" });
  await page.getByText("1 de 4 jogos").waitFor();
  assert.equal(await page.locator(".card-name").first().textContent(), "Celeste");
  await page.getByRole("combobox", { name: "Estado" }).selectOption({ label: "Todos os jogos" });
  await page.getByLabel("Ordenar por").selectOption({ label: "Mais jogados" });
  assert.equal(await page.locator(".card-name").first().textContent(), "Rogue Legacy");
  await page.getByRole("combobox", { name: "Estado" }).selectOption({ label: "Precisam de atenção" });
  await page.keyboard.press("Escape");
  await page.locator(".shelf").waitFor();
  await page.keyboard.press("l");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  assert.equal(await page.getByRole("combobox", { name: "Estado" }).inputValue(), "atencao", "o filtro continua marcado ao voltar");
  assert.equal(await page.locator(".card").count(), 1);
});

teste("biblioteca: a ordem mostra o dado que a explica e fica lembrada", async (page) => {
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("l");
  const ordem = page.getByLabel("Ordenar por");
  const nomes = () => page.locator(".card-name").allTextContents();
  assert.equal(await ordem.inputValue(), "recentes");
  assert.equal((await nomes())[0], "Animal Well");
  assert.equal(await page.locator(".card").first().locator(".card-tempo").textContent(), "há 10 min");
  await ordem.selectOption({ label: "Maiores no disco" });
  // Os tamanhos chegam depois da lista, e os cartões mudam de lugar.
  await page.locator(".card").first().getByText(/ GB$/).waitFor();
  const tamanhos = await page.locator(".card-tempo").allTextContents();
  const gb = tamanhos.map((t) => Number(/^([\d,.]+) GB$/.exec(t)?.[1].replace(",", ".") ?? 0)).filter(Boolean);
  assert.ok(gb.length > 5, tamanhos.join(" | "));
  assert.deepEqual(gb, [...gb].sort((a, b) => b - a));
  assert.equal((await nomes()).at(-1), "Hades", "sem o tamanho, o jogo fica no fim");
  await page.reload();
  await page.waitForSelector(".cap");
  await page.keyboard.press("l");
  assert.equal(await ordem.inputValue(), "tamanho");
  await ordem.selectOption({ label: "Nome (A a Z)" });
  assert.equal((await nomes())[1], "Celeste");
});

teste("início: a faixa segue a ordem escolhida, que é separada da Biblioteca e fica lembrada", async (page) => {
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap.is-focused");
  const ordem = page.getByLabel("Ordenar por");
  const primeira = (nome) => page.locator(".shelf .cap:first-child[aria-current]").and(page.getByRole("button", { name: nome })).waitFor();
  assert.equal(await ordem.inputValue(), "recentes");
  await primeira(/^Animal Well/);
  await ordem.selectOption({ label: "Maiores no disco" });
  await primeira(/^Death's Door/);
  await page.locator(".hero-meta").getByText("24,6 GB").waitFor();
  await ordem.selectOption({ label: "Mais jogados" });
  await primeira(/^Dead Cells/);
  // A plataforma escolhida respeita a ordem.
  await page.getByRole("tab", { name: /^Epic/ }).click();
  await primeira(/^Rogue Legacy/);
  await page.keyboard.press("2");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  assert.equal(await ordem.inputValue(), "recentes", "cada tela tem a sua ordem");
  await page.reload();
  await page.waitForSelector(".cap");
  assert.equal(await ordem.inputValue(), "tempo");
  await primeira(/^Dead Cells/);
});

teste("controle: chega ao seletor de ordem no Início e na Biblioteca", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap.is-focused");
  const ordem = page.getByLabel("Ordenar por");
  const noSeletor = () => page.locator("[data-libtab=ordem].is-focused").waitFor();
  const atalho = page.locator(".lib-ordem .glyph");
  assert.equal(await atalho.textContent(), "F");
  // Da primeira capa, longe do seletor: subir para nele, e descer volta à mesma capa.
  await apertar(12);
  await noSeletor();
  assert.equal(await atalho.textContent(), "X");
  assert.deepEqual(await page.locator(".legend-item span").allTextContents(), [], "no Início, cada atalho fica no próprio controle");
  assert.equal(await page.locator(".btn-play .glyph").isVisible(), false, "com o foco na ordem, A não joga");
  assert.deepEqual(await page.locator(".busca .glyph [role=img], .btn-menu .glyph, .hero-actions .btn-glass .glyph").evaluateAll((l) => l.map((e) => e.textContent.trim())), ["", "R3", "Y"]);
  assert.deepEqual(await page.locator(".glyph[data-direcao]").allTextContents(), ["LB", "RB", "LT", "RT"]);
  await apertar(13);
  await page.locator(".cap.is-focused[aria-label^='Animal Well']").waitFor();
  assert.equal(await page.locator(".btn-play .glyph").textContent(), "A");
  assert.equal(await page.locator(".btn-play .glyph").isVisible(), true);
  await page.getByRole("button", { name: "Jogar", exact: true }).first().focus();
  await apertar(13);
  await noSeletor();
  await apertar(0);
  const lista = page.getByRole("dialog", { name: "Ordenar por" });
  await lista.getByRole("button", { name: "Mais jogados" }).click();
  await lista.waitFor({ state: "detached" });
  assert.equal(await ordem.inputValue(), "tempo");
  // X abre a lista de onde estiver.
  await apertar(13);
  await page.locator(".cap.is-focused").waitFor();
  await apertar(2);
  await lista.waitFor();
  await apertar(1);
  await lista.waitFor({ state: "detached" });
  await apertar(5);
  await page.locator(".card.is-focused").waitFor();
  assert.equal(await atalho.textContent(), "X");
  assert.deepEqual(await page.locator(".legend-item span").allTextContents(), ["Abrir", "Início"]);
  await apertar(12);
  await page.locator("[data-libtab=estado].is-focused").waitFor();
  await apertar(15);
  await noSeletor();
  await apertar(12);
  await page.locator(".lib-head .is-focused").waitFor();
  await page.locator(".card").nth(2).focus();
  await apertar(2);
  await lista.waitFor();
});

teste("início: a conquista desbloqueada fora do app aparece ao voltar para ele", async (page) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}?cenario=preview`);
  await page.locator(".cartao-trofeus").getByText("12 de 28").waitFor();
  await page.evaluate(() => {
    window.__placar = { "Animal Well": [13, 28] };
    window.dispatchEvent(new Event("focus"));
  });
  await page.locator(".cartao-trofeus").getByText("13 de 28").waitFor();
});

teste("início: o cartão mostra as conquistas do jogo em destaque e abre a lista", async (page) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap");
  await destacar(page, /^Animal Well/);
  const cartao = page.locator(".cartao-trofeus");
  await cartao.getByText("12 de 28").waitFor();
  await cartao.getByText(/^Próxima/).waitFor();
  await destacar(page, /^Hyper Light Drifter/);
  await cartao.getByText("1 de 24").waitFor();
  await cartao.getByText(/^Desbloqueada há/).waitFor();
  await cartao.getByText("Colecionador de segredos").waitFor();
  await cartao.getByText("Encontre todas as salas escondidas da primeira região.").waitFor();
  await cartao.getByText(/^Próxima/).waitFor();
  assert.equal(await page.locator(".btn-trofeus").isVisible(), false, "o cartão substitui o botão");
  await destacar(page, /^Hollow Knight/);
  await cartao.getByText("Você desbloqueou todas.").waitFor();
  await destacar(page, /^Death's Door/);
  await cartao.waitFor({ state: "detached" });
  await destacar(page, /^Celeste/);
  await cartao.click();
  await page.getByRole("heading", { name: "Conquistas de Celeste" }).waitFor();
  await page.keyboard.press("Escape");
  // Sem espaço para o cartão, o botão volta.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".btn-trofeus").waitFor();
  assert.equal(await cartao.isVisible(), false);
});

// Controle simulado: o app lê navigator.getGamepads a cada quadro quando roda no navegador.
async function comControle(page) {
  await page.addInitScript(() => {
    const botoes = Array.from({ length: 17 }, () => ({ pressed: false }));
    navigator.getGamepads = () => [{ id: "Xbox", buttons: botoes, axes: [0, 0] }];
    // Espera quadros, não tempo: o app só vê o botão quando desenha, e um quadro lento perderia o toque.
    window.__botao = (i, v) => new Promise((ok) => {
      botoes[i].pressed = v;
      requestAnimationFrame(() => requestAnimationFrame(() => ok()));
    });
  });
  return async (i) => {
    // Aperta e solta na própria página: com a máquina ocupada, uma ida e volta entre os dois virava botão preso.
    await page.evaluate((n) => window.__botao(n, true).then(() => window.__botao(n, false)), i);
  };
}

teste("listas: teclado e controle escolhem uma opção", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=jogos`);
  await page.waitForSelector(".cap");
  await page.keyboard.press("Control+,");
  const lista = page.getByLabel("Versões guardadas por jogo");
  await lista.focus();
  await page.keyboard.press("Enter");
  const opcoes = page.getByRole("dialog", { name: "Versões guardadas por jogo" });
  await opcoes.getByRole("button", { name: "As 20 mais recentes" }).click();
  await page.getByText(/20 versões mais recentes/).waitFor();
  assert.equal(await lista.inputValue(), "20");
  await lista.focus();
  await apertar(0);
  await opcoes.waitFor();
  await apertar(13);
  await apertar(0);
  await opcoes.waitFor({ state: "detached" });
  await page.waitForFunction((el) => el.value === "10", await lista.elementHandle());
  await lista.focus();
  await apertar(0);
  await opcoes.waitFor();
  await apertar(1);
  await opcoes.waitFor({ state: "detached" });
  assert.equal(await lista.inputValue(), "10", "voltar não muda a escolha");
});

teste("controle: busca com o teclado na tela, salta itens e mostra os comandos", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap");
  await apertar(7);
  await page.getByRole("tab", { name: /^Steam/, selected: true }).waitFor();
  await page.waitForTimeout(260);
  await apertar(6);
  await page.getByRole("tab", { name: /^Todos/, selected: true }).waitFor();
  await apertar(10);
  await page.getByRole("dialog", { name: "Comandos" }).waitFor();
  await apertar(1);
  // O campo existe também no Início; digitar leva aos resultados.
  await apertar(8);
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Buscar jogo pelo nome");
  await apertar(0);
  const teclado = page.getByRole("dialog", { name: "Buscar jogo pelo nome" });
  for (const c of "had") await teclado.getByRole("button", { name: c, exact: true }).click();
  await teclado.getByRole("button", { name: "Pronto" }).click();
  assert.equal(await page.locator(".card").count(), 1);
  assert.equal(await page.getByLabel("Buscar jogo pelo nome").inputValue(), "had");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
});

teste("busca: digitar no Início mostra os resultados, Enter vai a eles e Esc limpa", async (page) => {
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap.is-focused");
  await page.keyboard.press("/");
  const campo = page.getByLabel("Buscar jogo pelo nome");
  await page.locator(".busca .is-focused").waitFor();
  await page.keyboard.type("hol");
  await page.getByRole("heading", { name: "Biblioteca" }).waitFor();
  assert.equal(await campo.inputValue(), "hol");
  assert.deepEqual(await page.locator(".card-name").allTextContents(), ["Hollow Knight"]);
  await page.keyboard.press("Enter");
  await page.locator(".card.is-focused").waitFor();
  await page.keyboard.press("/");
  await page.keyboard.press("Escape");
  assert.equal(await campo.inputValue(), "");
  assert.equal(await page.locator(".card").count(), 10);
  await page.keyboard.press("Escape");
  await page.locator(".card.is-focused").waitFor();
});

teste("biblioteca: com o controle, a legenda não cobre os jogos, e a loja fica na capa", async (page) => {
  const apertar = await comControle(page);
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap.is-focused");
  await apertar(5);
  await page.locator(".legend-item").first().waitFor();
  const sobra = await page.evaluate(() => document.querySelector(".legend").getBoundingClientRect().top - document.querySelector(".lib-grid").getBoundingClientRect().bottom);
  assert.ok(sobra >= 0, `a legenda cobre ${-sobra} px da lista`);
  assert.equal(await page.locator(".card", { hasText: "Hades" }).locator(".card-loja[data-origem=steam]").count(), 1);
  assert.equal(await page.locator(".card", { hasText: "Celeste" }).locator(".card-loja").count(), 0, "um jogo de pasta não tem loja");
});

teste("tela cheia: F11, Start e o menu alternam", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=preview`);
  await page.waitForSelector(".cap");
  const app = page.locator(".app");
  await page.keyboard.press("F11");
  await page.locator(".app[data-imersivo]").waitFor();
  await apertar(9);
  await page.locator(".app:not([data-imersivo])").waitFor();
  await peloMenu(page, "Tela cheia");
  await page.locator(".app[data-imersivo]").waitFor();
  // Em tela cheia, o fim do jogo é confirmado na tela.
  await destacar(page, /^Hades/);
  await page.locator(".hero").getByRole("button", { name: "Jogar" }).click();
  await page.locator(".toast").getByText("Hades: Save enviado para a pasta de sincronização.").waitFor();
  assert.equal(await app.getAttribute("data-imersivo"), "true");
});

teste("tela cheia: descansa sem uso e o primeiro botão só acorda", async (page) => {
  const apertar = await comControle(page);
  await page.goto(`${BASE}?cenario=preview&descanso=2500`);
  await page.waitForSelector(".cap");
  await page.waitForTimeout(3000);
  assert.equal(await page.locator(".descanso").count(), 0, "em janela não há tela de descanso");
  await apertar(9);
  await page.locator(".descanso").waitFor();
  await page.evaluate(contarPartidas);
  await apertar(0);
  await page.locator(".descanso").waitFor({ state: "detached" });
  await page.waitForTimeout(300);
  assert.equal(await page.locator(".hero").getByRole("button", { name: "Jogar" }).isEnabled(), true, "o botão que acorda não abre o jogo");
  await page.keyboard.press("F1");
  await page.getByRole("dialog", { name: "Menu" }).waitFor();
  await page.waitForTimeout(3000);
  assert.equal(await page.locator(".descanso").count(), 0, "um diálogo aberto impede o descanso");
});

teste("conflito achado fora do jogo: avisa e resolve sem abrir", async (page) => {
  await page.goto(`${BASE}?cenario=conflito-fora`);
  await destacar(page, /^Rogue Legacy/);
  await page.locator(".hero").getByText("Dois saves diferentes").waitFor();
  await page.getByRole("button", { name: "Escolher save" }).click();
  const dlg = page.getByRole("dialog", { name: "Dois saves diferentes" });
  await dlg.getByText(/PC-QUARTO/).waitFor();
  await dlg.getByRole("button", { name: "Usar o save deste PC" }).click();
  await page.locator(".toast").getByText(/o save deste PC foi enviado/).waitFor();
  await page.locator(".hero").getByText("Sincronizado", { exact: true }).waitFor();
});

teste("conflito ao fechar o jogo: pergunta na hora, sem trocar o save", async (page) => {
  await page.goto(`${BASE}?cenario=conflito-ao-fechar`);
  await destacar(page, /^Rogue Legacy/);
  await page.locator(".hero").getByRole("button", { name: "Jogar" }).click();
  const dlg = page.getByRole("dialog", { name: "Dois saves diferentes" });
  await dlg.getByRole("button", { name: "Cancelar" }).click();
  await page.locator(".hero").getByText("Dois saves diferentes").waitFor();
});

teste("save mais novo em outro PC aparece antes de abrir o jogo", async (page) => {
  await page.goto(`${BASE}?cenario=outro-pc-novo`);
  await destacar(page, /^Rogue Legacy/);
  await page.locator(".hero").getByText("Save mais novo na pasta").waitFor();
  await page.locator(".hero").getByText(/PC-QUARTO enviou/).waitFor();
});

teste("fundo: voltar a um jogo já visto mostra a arte dele, e não a do anterior", async (page) => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.route("**/steam/apps/**", (r) => r.fulfill({ contentType: "image/png", body: png, headers: { "access-control-allow-origin": "*" } }));
  // Hades sem arte: o fundo do jogo anterior também não pode ficar.
  await page.route("**/steam/apps/1145360/library_hero.jpg", (r) => r.abort());
  await page.goto(`${BASE}?cenario=preview`);
  const mostra = (id) => page.waitForFunction((n) => document.querySelector(".fundo-arte img[data-pronta]")?.src.includes(`/${n}/`), id);
  for (const [nome, id] of [["Celeste", 504230], ["Rogue Legacy", 241600], ["Celeste", 504230], ["Rogue Legacy", 241600], ["Celeste", 504230], ["Rogue Legacy", 241600], ["Hades", 1145360], ["Celeste", 504230]]) {
    await destacar(page, new RegExp(`^${nome}`));
    await mostra(id);
  }
});

teste("editar jogo salva nome e caminhos de save", async (page) => {
  await page.goto(`${BASE}?cenario=jogos`);
  await destacar(page, /^Rogue Legacy/);
  await page.getByRole("button", { name: "Detalhes" }).click();
  await page.getByRole("button", { name: "Editar jogo" }).click();
  await page.getByLabel("Nome do jogo").fill("Rogue Legacy Editado");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await page.getByRole("heading", { name: "Rogue Legacy Editado" }).waitFor();
});
