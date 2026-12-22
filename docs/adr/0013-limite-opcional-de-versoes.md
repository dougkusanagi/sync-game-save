# 0013. Limite opcional de versões por jogo

- Status: Aceito
- Data: 2026-12-21

## Contexto

Cada versão é uma cópia completa do save ([ADR 0003](0003-formato-da-pasta-da-nuvem.md)). Sem limpeza, a pasta da nuvem cresce a cada sessão, e os planos gratuitos desses serviços têm pouco espaço. O núcleo já sabia apagar versões antigas, mas nenhuma tela oferecia isso.

## Decisão

- Configurações → "Versões guardadas por jogo" oferece Todas (padrão), 50, 20 ou 10. A escolha fica em `settings` (`keep_versions`) e vale só para este PC.
- A limpeza de um jogo roda depois de um envio concluído dele. Ela mantém as versões mais recentes e nunca apaga a atual nem uma apontada por cópia de conflito ([ADR 0012](0012-base-ligada-a-pasta-e-conflitos-do-servico-de-nuvem.md)).
- Uma falha na limpeza vai só para o registro; o envio continua válido.
- Os backups locais não são apagados.

## Alternativas

- Limite ligado por padrão: apagaria versões de quem já usa o app sem uma escolha.
- Uma versão por dia nos últimos 30 dias, prevista no plano: mais difícil de explicar, e o limite simples já resolve o espaço.

## Consequências

- A limpeza é definitiva na pasta da nuvem e alcança versões criadas por outros PCs. O texto da tela diz isso.
- PCs com limites diferentes aplicam o menor deles quando enviam um save.
