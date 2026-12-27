export function duracao(secs: number): string {
  if (secs < 60) return secs === 0 ? "Ainda não jogado" : "Menos de 1 min";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function haQuanto(unix: number | null, agora = Date.now() / 1000): string {
  if (unix === null) return "nunca";
  const d = Math.max(0, agora - unix);
  if (d < 60) return "agora há pouco";
  if (d < 3600) return `há ${Math.floor(d / 60)} min`;
  if (d < 86400) return `há ${Math.floor(d / 3600)} h`;
  const dias = Math.floor(d / 86400);
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

/** Formata bytes em B, KB ou MB (padrão pt-BR). */
export function tamanhoLegivel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const nf = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  if (bytes < 1048576) return `${nf.format(bytes / 1024)} KB`;
  if (bytes < 1073741824) return `${nf.format(bytes / 1048576)} MB`;
  return `${nf.format(bytes / 1073741824)} GB`;
}

/** "10 arquivos · 15 KB"; sem tamanho conhecido, só a contagem. */
export function contagemDeArquivos(n: number, bytes = 0): string {
  return `${n} ${n === 1 ? "arquivo" : "arquivos"}${bytes > 0 ? ` · ${tamanhoLegivel(bytes)}` : ""}`;
}

/** "1793920203_PC-SALA" vira data e nome do PC. */
export function versaoLegivel(id: string): { quando: string; pc: string } {
  const [secs, ...resto] = id.split("_");
  const n = Number(secs);
  const quando = Number.isFinite(n) && n > 0 ? new Date(n * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : id;
  return { quando, pc: resto.join("_").replace(/~sgs-\d+$/, "") || "PC desconhecido" };
}

/** Formata segundos desde 1970 em data e hora curtas em pt-BR. */
export function dataHoraLegivel(unix: number | null): string {
  if (unix === null || !Number.isFinite(unix) || unix <= 0) return "data desconhecida";
  return new Date(unix * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** "Hoje, 22:14", "Ontem, 22:14" ou "5 de novembro, 22:14". De outro ano, só o dia. */
export function quandoLegivel(unix: number | null, agora = new Date()): string {
  if (!unix) return "Data desconhecida";
  const d = new Date(unix * 1000);
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(agora) - dia(d)) / 86400000);
  if (d.getFullYear() !== agora.getFullYear() && dias > 1) return d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
  const texto = dias === 0 ? "Hoje" : dias === 1 ? "Ontem" : d.toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
  return `${texto}, ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}
