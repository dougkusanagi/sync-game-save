// Nomes legíveis para os marcadores que o catálogo usa no lugar das pastas do sistema.
const PASTAS: Record<string, string> = {
  base: "Pasta do jogo",
  home: "Pasta do usuário",
  winDocuments: "Documentos",
  winAppData: "AppData/Roaming",
  winLocalAppData: "AppData/Local",
  winPublic: "Usuários/Público",
  winProgramData: "ProgramData",
  xdgData: "~/.local/share",
  xdgConfig: "~/.config",
};

/** "<winDocuments>/SavedGames" vira "Documentos/SavedGames". Marcador desconhecido fica como está. */
export function caminhoLegivel(logico: string): string {
  return logico.replace(/^<(\w+)>/, (tudo, nome: string) => PASTAS[nome] ?? tudo);
}
