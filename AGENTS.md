# Instruções para agentes

Leia também o `MEMORY.md` (armadilhas e chaves) e o `README.md` (como rodar e testar).

## Lançar uma versão

Use sempre `scripts/release.sh`, no Git Bash do Windows. Não gere, assine nem envie a tag à mão, e não crie workflows do GitHub para isso: os instaladores saem deste PC, com Windows e WSL.

1. Atualize a versão em `package.json`, `main.go`, `build/config.yml`, `build/windows/info.json` e `build/windows/nsis/project.nsi`. Ajuste também a versão esperada em `src/mock.ts`, `e2e/run.cjs` (que cita ainda a versão seguinte, da atualização simulada) e `e2e/wails-smoke.cjs`.
2. Junte os fragmentos de `changelog/unreleased/` em `changelog/X.Y.Z.md` e apague-os. Esse texto vira as notas do release.
3. Faça o commit `chore(release): versão X.Y.Z` no `main` e o push dele. O hook roda a validação completa.
4. Rode `scripts/release.sh X.Y.Z`. Ele gera e assina os arquivos em `bin/release/vX.Y.Z` e envia a tag. Se algo falhar antes do envio da tag, corrija e rode de novo.
5. Só com autorização do usuário, rode `scripts/release.sh X.Y.Z --publicar`. O release oferece a atualização a todos os PCs. No mesmo commit, ele aproveita os arquivos já gerados.

Uma tag enviada não muda: qualquer correção depois dela exige uma versão nova.

## Instalar neste PC

- Antes de fechar o app, confira que nenhum jogo foi aberto por ele: fechar no meio impede o envio do save.
- Instale com `bin/release/vX.Y.Z/sync-game-save-amd64-installer.exe /S`.
- Reabra o app fora da sessão do agente, por exemplo com `Invoke-CimMethod Win32_Process Create`. Aberto com `Start-Process`, ele pode ser encerrado junto com a sessão.
