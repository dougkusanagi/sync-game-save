# Memória do projeto

- A chave minisign do atualizador do Tauri (v1.x) fica em `C:\Users\dl_ag\.tauri\sync-game-save.key` (sem senha); a pública está em `src-tauri/tauri.conf.json` no `main`. Todo release ainda precisa dela, para quem está na v1.x; `scripts/release.sh` assina o instalador e gera o `latest.json`.
- `wails3 package` precisa do `makensis` no PATH; existe um NSIS 3.13 em `C:\Users\dl_ag\AppData\Local\mygo\nsis-3.13\Bin`.
- Testes do app com WebView real (`bun run e2e:wails`) abrem a janela fora da tela; janela oculta (`Hidden`) não renderiza e trava capturas.
- A chave privada do atualizador da versão Go (Ed25519, PEM, sem senha) fica em `C:\Users\dl_ag\.sgs\updater-ed25519.pem`; a pública está em `build/updater-public.pem`. `scripts/release.sh` gera o manifesto de cada release (ADR 0009). Se a privada se perder, as instalações existentes não conseguem atualizar pelo app.
- No Windows com Node v24, subir o Vite 8 via `node` trava requisições de módulos no Chromium; `e2e/run.cjs` sobe o Vite via `bun node_modules/vite/bin/vite.js`.
- `windows.EnumWindows` em Go (`x/sys/windows`) devolve `syscall.EINVAL` quando retorna 0 com `GetLastError() == 0` (processos sem janelas); `requestClose` ignora `EINVAL` e `ERROR_INVALID_PARAMETER`.
- O toast do Windows pode não aparecer com um app em tela cheia aberto; confira o histórico de notificações (`wpndatabase.db-wal`) antes de procurar defeito no app. O que falta validar com hardware está em "Limites conhecidos", no README.
- A instalação e a desinstalação silenciosas (`/S`) do instalador NSIS funcionam; o instalador por usuário usa `%LOCALAPPDATA%\Sync Game Save`. Teste de toast: provoque um erro em `Jogar` (executável inexistente) com o build `sgs_e2e` e uma pasta de dados temporária.
- O CSS compilado pode diferir do servidor de desenvolvimento (na 2.6.0, a conversão de `light-dark()` deixou as cores inválidas). Confira mudanças visuais também com `bun run build` e `vite preview`.
