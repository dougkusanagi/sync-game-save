import { describe, expect, test } from "bun:test";
import type { Game } from "./api";
import { caminhoLegivel } from "./caminhos";
import { emConflito, infoSync, naoEnviado, precisaDeAtencao, saveDaPartidaInterrompida } from "./estadoSync";
import { contagemDeArquivos, haQuanto } from "./format";

const jogo = (extra: Partial<Game>): Game => ({ id: 1, name: "Jogo", exe: "", install_dir: null, catalog_id: null, save_paths: ["a"], base_digest: null, last_sync_at: 100, playtime_secs: 0, last_played_at: 90, ...extra });

describe("estado do save", () => {
  test("a espera pela loja diz qual loja e quando ela precisa de resposta", () => {
    const j = jogo({ loja: { nome: "steam", id: "10", nuvem: "loja" } });
    expect(infoSync(j, "abrindo")).toMatchObject({ tom: "info", rotulo: "Abrindo pela Steam…" });
    expect(infoSync(j, "loja_espera")).toMatchObject({ tom: "warn", rotulo: "A Steam precisa da sua resposta" });
    expect(infoSync(j, "loja_demora").tom).toBe("warn");
    expect(infoSync(j, "conferindo").rotulo).toBe("Conferindo o save…");
  });
  test("partida interrompida só promete o que o app conferiu", () => {
    const com = (estado: "em_dia" | "enviar" | "conflito" | "indisponivel") => saveDaPartidaInterrompida({ save: { id: 1, estado, pc: "" } });
    expect(com("em_dia")).toContain("já está guardado");
    expect(com("enviar")).toContain("só neste PC");
    expect(com("conflito")).toContain("saves diferentes");
    for (const t of [com("indisponivel"), saveDaPartidaInterrompida()]) expect(t).toContain("não conseguiu confirmar");
    expect(saveDaPartidaInterrompida({ loja: { nome: "epic", id: "a", nuvem: "loja" }, save: { id: 1, estado: "conflito", pc: "" } })).toBe("A Epic Games cuida do save deste jogo.");
  });
  test("jogar sem enviar o save deixa de aparecer como sincronizado", () => {
    const j = jogo({ last_played_at: 200 });
    expect(naoEnviado(j)).toBe(true);
    expect(precisaDeAtencao(j)).toBe(true);
    expect(infoSync(j).rotulo).toBe("Save não enviado");
    expect(infoSync(j).tom).toBe("warn");
  });
  test("envio igual ou posterior ao jogo está em dia", () => {
    for (const last_played_at of [null, 90, 100]) expect(infoSync(jogo({ last_played_at })).tom).toBe("ok");
  });
  test("sem pasta de save ou sem nenhum envio pede atenção, mas não é save pendente", () => {
    for (const j of [jogo({ save_paths: [], last_played_at: 200 }), jogo({ last_sync_at: null })]) {
      expect(precisaDeAtencao(j)).toBe(true);
      expect(naoEnviado(j)).toBe(false);
    }
  });
});

describe("comparação real com a pasta", () => {
  const com = (estado: NonNullable<Game["save"]>["estado"], extra: Partial<Game> = {}) => jogo({ save: { id: 1, estado, pc: "PC-B" }, ...extra });
  test("save alterado fora do app não aparece como sincronizado", () => {
    expect(infoSync(com("enviar"))).toMatchObject({ tom: "warn", rotulo: "Save não enviado" });
    expect(precisaDeAtencao(com("enviar"))).toBe(true);
  });
  test("a comparação vale mais que as datas", () => {
    expect(infoSync(com("em_dia", { last_played_at: 200 })).rotulo).toBe("Sincronizado");
  });
  test("conflito pede uma escolha, menos quando a loja sincroniza", () => {
    expect(precisaDeAtencao(com("conflito"))).toBe(true);
    const loja = { nome: "steam", id: "10", nuvem: "loja" } as const;
    expect(emConflito(com("conflito", { loja }))).toBe(false);
    expect(precisaDeAtencao(com("conflito", { loja }))).toBe(false);
  });
  test("save mais novo de outro PC é informado sem pedir ação", () => {
    expect(infoSync(com("receber")).detalhe).toContain("PC-B");
    expect(precisaDeAtencao(com("receber"))).toBe(false);
  });
  test("sem conseguir conferir, não promete que está sincronizado", () => {
    expect(infoSync(com("indisponivel")).tom).toBe("dim");
    expect(precisaDeAtencao(com("indisponivel", { last_played_at: 200 }))).toBe(true);
  });
});

describe("jogos com o save na nuvem da loja", () => {
  const loja = { nome: "steam", id: "10", nuvem: "loja" } as const;
  test("sem cópia ou sem pasta conhecida não pede atenção", () => {
    for (const j of [jogo({ loja, last_sync_at: null }), jogo({ loja, save_paths: [] })]) {
      expect(precisaDeAtencao(j)).toBe(false);
      expect(infoSync(j)).toMatchObject({ tom: "ok", rotulo: "Nuvem da Steam" });
    }
  });
  test("a cópia que faltou depois de jogar continua aparecendo", () => {
    expect(precisaDeAtencao(jogo({ loja, last_played_at: 200 }))).toBe(true);
  });
  test("se o app sincroniza, vale a regra comum", () => {
    expect(precisaDeAtencao(jogo({ loja: { ...loja, nuvem: "app" }, last_sync_at: null }))).toBe(true);
  });
});

describe("textos", () => {
  test("marcadores do catálogo viram nomes de pasta", () => {
    expect(caminhoLegivel("<winDocuments>/SavedGames/X")).toBe("Documentos/SavedGames/X");
    expect(caminhoLegivel("<base>/Saves")).toBe("Pasta do jogo/Saves");
    expect(caminhoLegivel("<novo>/X")).toBe("<novo>/X");
    expect(caminhoLegivel("C:/Jogos/save.sav")).toBe("C:/Jogos/save.sav");
  });
  test("singular e plural", () => {
    expect(contagemDeArquivos(1)).toBe("1 arquivo");
    expect(contagemDeArquivos(10, 15360)).toBe("10 arquivos · 15 KB");
    expect(haQuanto(0, 86400)).toBe("há 1 dia");
    expect(haQuanto(0, 86400 * 3)).toBe("há 3 dias");
  });
});
