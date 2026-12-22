#!/usr/bin/env bash
#
# Validações locais exigidas antes de push, PR ou merge. Não altera arquivos versionados.
# Uso: scripts/validate.sh [--full|--quick]
#
# --full  (padrão) toda a validação; é a que o hook pre-push roda.
# --quick tipos, testes unitários da interface e testes Go; sem os testes E2E. Para conferir durante o trabalho.

set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1

mode="${1:---full}"
mode="${mode#--}"
if [[ "$mode" != full && "$mode" != quick ]]; then
    echo 'Uso: scripts/validate.sh [--full|--quick]' >&2
    exit 1
fi

# Arquivos gerados que o git não guarda, mas de que os testes dependem.
if [[ ! -d node_modules ]]; then
    echo 'Faltam as dependências da interface. Rode: bun install' >&2
    exit 1
fi
if [[ ! -d frontend/bindings ]]; then
    echo 'Falta a ponte entre a interface e o Go. Rode: wails3 task common:generate:bindings' >&2
    exit 1
fi
if [[ ! -f dist/index.html ]]; then
    echo 'Falta a interface compilada, que entra no app Go. Rode: bun run build' >&2
    exit 1
fi

started_at="$(date +%s)"
log_directory="$(mktemp -d)"
trap 'rm -rf "$log_directory"' EXIT

status=0
names=()
pids=()

report() {
    local name="$1" code="$2"
    if [[ "$code" == 0 ]]; then
        printf 'ok      %s\n' "$name"
    else
        status=1
        printf 'FALHOU  %s\n' "$name"
        tail -n 40 "$log_directory/$name.log" | sed 's/^/        /'
    fi
}

# Roda uma validação em paralelo com as outras.
run_check() {
    local name="$1"
    shift
    "$@" >"$log_directory/$name.log" 2>&1 &
    names+=("$name")
    pids+=("$!")
}

# Espera as validações em paralelo e mostra o resultado de cada uma.
wait_checks() {
    local index code
    for index in "${!pids[@]}"; do
        code=0
        wait "${pids[$index]}" || code=$?
        report "${names[$index]}" "$code"
    done
}

# Roda uma validação sozinha.
run_alone() {
    local name="$1" code=0
    shift
    "$@" >"$log_directory/$name.log" 2>&1 || code=$?
    report "$name" "$code"
}

run_check tipos bun run tsc
run_check interface bun test src
run_check go go test ./...
wait_checks

# Os testes E2E abrem navegador: rodam um de cada vez, depois dos demais.
if [[ "$mode" == full && "$status" == 0 ]]; then
    # Porta própria: na 1420 pode haver um servidor de desenvolvimento com outro código.
    run_alone e2e env PORTA=14321 bun run e2e
    if [[ "${OS:-}" == Windows_NT ]]; then
        run_alone e2e-wails bun run e2e:wails
    fi
fi

printf 'Validação local (%s): %s segundos.\n' "$mode" "$(($(date +%s) - started_at))"

# Registra a árvore validada para o pre-push não repetir a mesma validação.
# A validação completa também vale como rápida.
if [[ "$status" == 0 && -z "$(git status --porcelain --untracked-files=no)" ]]; then
    tree="$(git rev-parse 'HEAD^{tree}')"
    git_directory="$(git rev-parse --git-dir)"
    echo "$tree" >"$git_directory/validated-tree-$mode"
    [[ "$mode" == full ]] && echo "$tree" >"$git_directory/validated-tree-quick"
fi

exit "$status"
