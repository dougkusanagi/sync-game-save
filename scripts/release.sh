#!/usr/bin/env bash
#
# Gera, assina e marca uma versão neste PC: instalador do Windows aqui e AppImage no WSL.
# Uso: scripts/release.sh X.Y.Z [--publicar]
#
# Antes: faça o commit de versão no main (fontes de versão e changelog/X.Y.Z.md) e o push dele.
#
# Sem --publicar, para depois de gerar os arquivos em bin/release/vX.Y.Z e enviar a tag.
# --publicar também cria o release no GitHub, que oferece a atualização a todos os PCs.
# Rodar de novo no mesmo commit aproveita os arquivos já gerados.
#
# Chaves (fora do repositório): SGS_CHAVE_ED25519 e SGS_CHAVE_TAURI trocam os caminhos padrão.

set -euo pipefail

falhar() { echo "Erro: $*" >&2; exit 1; }

versao="${1:-}"
[[ "$versao" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || falhar 'uso: scripts/release.sh X.Y.Z [--publicar]'
case "${2:-}" in
    '') publicar=0 ;;
    --publicar) publicar=1 ;;
    *) falhar "opção desconhecida: $2" ;;
esac
[[ "${OS:-}" == Windows_NT ]] || falhar 'rode no Windows (Git Bash); o AppImage é gerado pelo WSL.'

cd "$(git rev-parse --show-toplevel)"

tag="v$versao"
notas="changelog/$versao.md"
saida="bin/release/$tag"
exe=sync-game-save.exe
instalador=sync-game-save-amd64-installer.exe
appimage=sync-game-save-x86_64.AppImage
chave="${SGS_CHAVE_ED25519:-$HOME/.sgs/updater-ed25519.pem}"
chave_tauri="${SGS_CHAVE_TAURI:-$HOME/.tauri/sync-game-save.key}"

echo '== Conferindo'
[[ "$(git branch --show-current)" == main ]] || falhar 'o lançamento sai do branch main.'
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || falhar 'há alterações sem commit.'
git fetch --quiet origin main --tags
commit="$(git rev-parse HEAD)"
[[ "$commit" == "$(git rev-parse origin/main)" ]] || falhar 'o main local e o do GitHub estão diferentes. Faça o push antes.'
[[ -f "$notas" ]] || falhar "falta $notas."
[[ -z "$(git ls-files changelog/unreleased)" ]] || falhar "há novidades em changelog/unreleased; junte-as em $notas."
for fonte in package.json main.go build/config.yml build/windows/info.json build/windows/nsis/project.nsi; do
    grep -qF "\"$versao\"" "$fonte" || falhar "$fonte não está na versão $versao."
done
if git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
    [[ "$(git rev-parse "$tag^{commit}")" == "$commit" ]] || falhar "a tag $tag já existe em outro commit; use uma versão nova."
fi
[[ -f "$chave" ]] || falhar "falta a chave do atualizador: $chave"
[[ -f "$chave_tauri" ]] || falhar "falta a chave da v1.x: $chave_tauri"
# Com a chave errada, nenhum PC aceitaria a atualização.
[[ "$(openssl pkey -in "$chave" -pubout | tr -d '\r')" == "$(tr -d '\r' <build/updater-public.pem)" ]] ||
    falhar 'a chave do atualizador não é o par de build/updater-public.pem.'
if ! command -v makensis >/dev/null; then
    nsis="$(compgen -G "$(cygpath "$LOCALAPPDATA")/mygo/nsis-*/Bin" | tail -n 1 || true)"
    [[ -n "$nsis" ]] || falhar 'falta o makensis (NSIS) no PATH.'
    PATH="$PATH:$nsis"
fi
for programa in go bun wails3 gh wsl.exe; do
    command -v "$programa" >/dev/null || falhar "falta o programa $programa."
done
if [[ "$publicar" == 1 ]] && gh release view "$tag" >/dev/null 2>&1; then
    falhar "o release $tag já foi publicado."
fi

if [[ -f "$saida/commit" && "$(cat "$saida/commit")" == "$commit" ]] && (cd "$saida" && sha256sum --quiet -c SHA256SUMS); then
    echo "== Aproveitando os arquivos já gerados em $saida"
else
    echo '== Validando'
    if [[ "$(cat "$(git rev-parse --git-dir)/validated-tree-full" 2>/dev/null)" == "$(git rev-parse 'HEAD^{tree}')" ]]; then
        echo 'Validação completa já aprovada para este código.'
    else
        scripts/validate.sh --full
    fi

    echo '== Gerando os instaladores (Windows e Linux ao mesmo tempo)'
    rm -rf "$saida"
    mkdir -p "$saida"
    trabalho="$(mktemp -d)"
    trap 'rm -rf "$trabalho"' EXIT
    bun run build >"$trabalho/interface.log" 2>&1 || { cat "$trabalho/interface.log" >&2; falhar 'a interface não compilou.'; }
    git archive --format=tar -o "$trabalho/codigo.tar" HEAD
    tar -cf "$trabalho/dist.tar" dist
    no_wsl() { cygpath -am "$1" | sed -E 's|^([A-Za-z]):|/mnt/\L\1|'; }
    MSYS_NO_PATHCONV=1 wsl.exe -- bash "$(no_wsl scripts/appimage.sh)" "$(no_wsl "$trabalho")" >"$trabalho/linux.log" 2>&1 &
    linux=$!
    wails3 package >"$trabalho/windows.log" 2>&1 &
    windows=$!
    erro=0
    wait "$windows" || { tail -n 40 "$trabalho/windows.log" >&2; erro=1; }
    wait "$linux" || { tail -n 40 "$trabalho/linux.log" >&2; erro=1; }
    [[ "$erro" == 0 ]] || falhar 'um dos instaladores não foi gerado. Nada foi enviado.'
    [[ -z "$(git status --porcelain --untracked-files=no)" ]] || falhar 'a compilação alterou arquivos do repositório.'
    cp "bin/$exe" "bin/$instalador" "$trabalho/$appimage" "$saida/"

    echo '== Assinando'
    url="https://github.com/dougkusanagi/sync-game-save/releases/download/$tag"
    bunx @tauri-apps/cli@2 signer sign -f "$(cygpath -m "$chave_tauri")" -p "" "$saida/$instalador" >/dev/null
    go run ./cmd/assinar ponte --versao "$versao" --notas "$notas" --url "$url/$instalador" --assinatura "$saida/$instalador.sig" --saida "$saida/latest.json"
    go run ./cmd/assinar manifesto --chave "$(cygpath -m "$chave")" --versao "$versao" --notas "$notas" --arquivo "$saida/$exe" --url "$url/$exe" --saida "$saida/latest-wails.json"
    (cd "$saida" && sha256sum -b "$exe" "$instalador" "$appimage" >SHA256SUMS)
    # Por último: só um conjunto completo pode ser aproveitado depois.
    echo "$commit" >"$saida/commit"
fi

echo '== Enviando a tag'
git rev-parse -q --verify "refs/tags/$tag" >/dev/null || git tag -a "$tag" -m "Versão $versao"
git push --quiet origin "refs/tags/$tag"

if [[ "$publicar" == 0 ]]; then
    echo "Pronto: $tag enviada e arquivos em $saida. Para publicar: scripts/release.sh $versao --publicar"
    exit 0
fi

echo '== Publicando'
gh release create "$tag" --verify-tag --title "Sync Game Save $versao" --notes-file "$notas" --latest \
    "$saida/$exe" "$saida/$instalador" "$saida/$instalador.sig" "$saida/$appimage" \
    "$saida/SHA256SUMS" "$saida/latest.json" "$saida/latest-wails.json"
# Confere o que os outros PCs vão baixar.
baixado="$(mktemp -d)"
gh release download "$tag" --dir "$baixado"
(cd "$baixado" && sha256sum --quiet -c SHA256SUMS) || falhar 'os arquivos publicados não conferem com os gerados.'
for arquivo in latest.json latest-wails.json "$instalador.sig"; do
    cmp "$saida/$arquivo" "$baixado/$arquivo" || falhar "$arquivo foi publicado diferente do gerado."
done
rm -rf "$baixado"
echo "Publicado: $(gh release view "$tag" --json url --jq .url)"
