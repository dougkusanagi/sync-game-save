# 0017. Leitura dos jogos do launcher novo da Epic

- Status: Aceito
- Data: 2026-12-23

## Contexto

A Epic refez o launcher (visto na versão 0.139.0). Ele fica em `%LOCALAPPDATA%\Epic Games\Launcher` e não usa mais a pasta `Manifests` em `%PROGRAMDATA%`, de onde o app lia os jogos (ADR 0014). Quem migrou ficava com a Epic como "não encontrada".

## Decisão

- O app lê `%LOCALAPPDATA%\com.epicgames.eglv2\installations.jsonl` e, para nome, categoria e nuvem, `cache\prod\catalog-cache.json`. Sem o cache, vale o nome da pasta.
- A leitura antiga continua. Se os dois launchers tiverem o mesmo jogo, vale o novo.
- O atributo `CloudSaveFolder` do catálogo da Epic indica que ela guarda o save. A ausência dele só decide quando o catálogo do Ludusavi não conhece a resposta; se os dois discordarem, a loja fica com o save, como na ADR 0014.
- O app não lê a pasta `auth` do launcher e não grava nada nos arquivos dele.

## Alternativas

- Usar a cópia dos manifestos antigos em `import-scan`: ela é feita só na migração e não traz jogos instalados depois.
- Ler `.egstore` na pasta de cada jogo: o manifesto não está em texto, e seria preciso saber antes onde estão os jogos.

## Consequências

- O formato não é documentado pela Epic e pode mudar sem aviso. Nesse caso, a importação deixa de listar os jogos, mas os já vinculados continuam abrindo pela Epic.
- O launcher novo registra o mesmo endereço `com.epicgames.launcher://`. A abertura de um jogo por ele ainda não foi validada na prática.
