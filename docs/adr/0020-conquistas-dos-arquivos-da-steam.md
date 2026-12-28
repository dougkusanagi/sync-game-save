# 0020. Conquistas e tempo de jogo lidos dos arquivos da Steam neste PC

- Status: Aceito
- Data: 2026-12-27

## Contexto

O app lia as conquistas da Steam pelo perfil público na internet. Com os detalhes dos jogos visíveis só para amigos, que é um ajuste comum de privacidade, nenhum progresso aparecia. O MIO: Memories in Orbit é um caso real: tinha conquistas desbloqueadas e o app não mostrava nenhuma. Mesmo com o perfil público, um jogo só mostrava a contagem depois da primeira consulta.

A Steam guarda neste PC a lista de conquistas de cada jogo e o progresso da conta, em `appcache/stats`, e a última partida e o tempo de jogo, em `userdata/<conta>/config/localconfig.vdf`.

## Decisão

- O app lê esses arquivos, sem gravar nada neles, para os jogos da Steam e para os jogos ligados a um número da Steam.
- Quando o perfil também responde, o app junta as duas fontes: uma conquista desbloqueada em qualquer uma conta como desbloqueada.
- Quando o perfil não responde (fechado, sem conta configurada ou sem internet), valem os arquivos deste PC. A raridade continua vindo da consulta pública da Steam, que não depende do perfil.
- Os arquivos só são usados quando a conta escolhida em Configurações é a mesma que está em uso na Steam deste PC.
- O que vem dos arquivos também entra no cache do app, com data de consulta zero enquanto não houver consulta à internet. A interface relê os arquivos a cada minuto e ao voltar para o app.
- O app nunca grava conquistas na Steam nem na Epic: quem as registra é o próprio jogo.
- A última partida e o tempo informados pela Steam ficam em campos próprios (`jogado_na_loja`, `tempo_na_loja`), sem entrar no banco. O campo `last_played_at` continua só com as partidas acompanhadas pelo app, porque decide o aviso de save não enviado.

## Alternativas

- Pedir que o usuário abra o perfil: troca a privacidade dele por uma contagem.
- Pedir uma chave de API da Steam: exige um cadastro, e o acesso do app à chave é maior que o necessário.
- Usar a biblioteca oficial da Steam (Steamworks): o app se passaria pelo jogo, e a Steam mostraria o jogo como aberto.

## Consequências

- As contagens aparecem na abertura do app, sem internet e sem mudar a privacidade do perfil.
- A Steam só guarda os arquivos de um jogo depois de abri-lo ou de mostrar a página dele neste PC. Sem eles, vale a consulta ao perfil.
- O formato não é documentado pela Valve e pode mudar. Se o app não reconhecer um arquivo, ele o ignora e usa o perfil.
- As conquistas da Epic Games continuam sem progresso. Em 2026-12-27, o launcher 2 da Epic não guardava o progresso no PC, e os endereços de consulta dela respondiam com uma verificação antirrobô. As saídas restantes, usar o login salvo do launcher ou pedir o login da Epic no app, dariam ao app acesso à conta inteira.
- A leitura foi conferida com os arquivos reais de uma conta com perfil visível só para amigos.
