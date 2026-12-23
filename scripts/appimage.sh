#!/usr/bin/env bash
#
# Gera o AppImage e confere se ele abre. Roda no Linux (WSL), chamado por scripts/release.sh.
# Uso: scripts/appimage.sh <pasta com codigo.tar e dist.tar>; o AppImage sai na mesma pasta.

set -euo pipefail

entrada="$1"
nome=sync-game-save
appimage="$nome-x86_64.AppImage"
# Sem o PATH do Windows, que o WSL acrescenta: os programas usados são os do Linux.
export PATH="$HOME/go/bin:$HOME/.bun/bin:/usr/local/go/bin:/usr/local/bin:/usr/bin:/bin"

# Pasta no disco do Linux: compilar em /mnt/c é bem mais lento.
pasta="$(mktemp -d)"
trap 'rm -rf "$pasta"' EXIT
cd "$pasta"
tar xf "$entrada/codigo.tar"
tar xf "$entrada/dist.tar"

mkdir -p pacote saida
CGO_ENABLED=1 go build -tags production -trimpath -buildvcs=false -ldflags='-w -s' -o "pacote/$nome" .
cp build/appicon.png "pacote/$nome.png"
cd pacote
wails3 generate .desktop -name "$nome" -exec "$nome" -icon "$nome" -outputfile "$nome.desktop" -categories 'Game;'
wails3 generate appimage -binary "$nome" -icon "$nome.png" -desktopfile "$nome.desktop" -outputdir ../saida -builddir "$pasta/pacote/build"
cd ..

# Abre com dados temporários: deve continuar aberto até o limite (código 124 do timeout).
teste="$pasta/teste"
mkdir "$teste"
codigo=0
HOME="$teste" XDG_CONFIG_HOME="$teste/config" XDG_DATA_HOME="$teste/dados" XDG_CACHE_HOME="$teste/cache" \
    APPIMAGE_EXTRACT_AND_RUN=1 timeout 15 "saida/$appimage" || codigo=$?
[[ "$codigo" == 124 ]] || { echo "O AppImage fechou sozinho (código $codigo)." >&2; exit 1; }

cp "saida/$appimage" "$entrada/"
