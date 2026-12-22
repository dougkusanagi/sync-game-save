# Identidade visual

O símbolo é um S formado por duas fitas que se encaixam: dois PCs que passam o save um para o outro.

![Seis opções de logo estudadas](opcoes.png)

- **Escolha:** a forma da opção “Revezamento” com as cores da opção “Prisma”. O verde original se confundia com o estado “Sincronizado”; o losango do “Prisma” lembrava o logo do Ethereum.
- **Fonte do ícone:** `assets/icon.svg`. Dele saem `build/appicon.png` (1024×1024), `build/tray.png` (64×64) e, com `wails3 task common:generate:icons`, `icon.ico` e `icons.icns`. Ao mudar a forma, atualize também `src/Marca.tsx`.
- **Cores:** ciano `#5ff0e4` e violeta `#9b83ff` no tema escuro; `#0a9c93` e `#6540ed` no claro (tokens `--sgs-marca-a` e `--sgs-marca-b`). O violeta também marca foco e seleção. Verde, amarelo e vermelho ficam só para o estado do save.
- **Fonte do nome:** Outfit, peso 700.
