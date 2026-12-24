# Plano: conquistas, perfil com backup e interface focada no jogo

Tipo: tarefa

## Objetivo

Não perder conquistas nem dados do usuário e deixar a interface mais limpa. Termina quando: os jogos de loja abrem pela loja, os demais têm conquistas acompanhadas no app, esses dados têm backup e podem ser sincronizados por uma conta, e o Início segue o mock aprovado.

## Passos

### 1. Jogos ligados à loja

- [x] Ler os jogos do launcher novo da Epic (ADR 0017).
- [x] Ligar à Epic os 9 jogos da biblioteca do Douglas.
- [ ] Abrir um jogo pela Epic a partir do app e conferir: tempo de jogo, save e uma conquista registrada.
- [ ] Avisar quando um jogo da biblioteca estiver instalado por uma loja e sem vínculo, com um botão para ligar.

### 2. Banco local do perfil

- [ ] Criar `perfil.db`, separado do `library.db`. O `library.db` guarda caminhos deste PC, e versões antigas do app recusam um esquema mais novo dele.
- [ ] Guardar só o que é do usuário e vale em qualquer PC: conquistas acompanhadas, notas e tempo de jogo por jogo. Ficam fora: caminhos, chaves de API e contas das lojas.
- [ ] Preparar para a sincronização futura: identificador único por registro, data de alteração, PC de origem e marca de exclusão, em vez de apagar.
- [ ] Identificar o jogo pelo número da Steam ou da Epic; sem eles, pelo catálogo ou por um identificador próprio.

### 3. Conquistas de jogos sem loja

- [ ] Buscar a lista de conquistas na página pública da Steam (nome, descrição, ícone e raridade), sem precisar ter o jogo.
- [ ] Permitir marcar e desmarcar cada conquista, com a data. Mostrar como "acompanhada por você", separada das oficiais.
- [ ] Em jogos da Epic, não mostrar o progresso da conta Steam como se fosse o da Epic (hoje, Rogue Legacy aparece com 0 de 29).
- [ ] Pesquisar se dá para ler as conquistas da Epic.
- [ ] Depois: detectar pelo save, só nos jogos em que ele mostra claramente o que foi desbloqueado.

### 4. Backup do perfil e recomendação do OneDrive

- [ ] Deixar o usuário escolher onde guardar o backup. Sugerir o OneDrive quando a pasta dele existir no PC, já que ele vem no Windows; as outras opções continuam iguais.
- [ ] Fazer a mesma sugestão na escolha da pasta dos saves, no primeiro uso e em Configurações. Hoje o texto só cita o OneDrive entre outros serviços.
- [ ] Copiar o banco com `VACUUM INTO`, para um arquivo temporário que depois troca de nome. Nunca deixar o banco em uso dentro do OneDrive: a sincronização pode corrompê-lo.
- [ ] Fazer backup automático depois de mudanças, com um arquivo por PC e as últimas cópias guardadas. Mostrar a data do último backup e avisar quando falhar.
- [ ] Restaurar pela interface, com cópia do banco atual antes da troca.

### 5. Conta e sincronização na Cloudflare

Só começa com o banco local e o backup em uso.

Decidido em 2026-12-24: o serviço fica na Cloudflare do Douglas, para ele e poucas pessoas convidadas. Não há cadastro público: só cria conta quem tem um código de convite que expira. Sem conta, o app segue com o banco local e o backup.

- [ ] Escrever o ADR antes do código: login, dados enviados, custo, privacidade e exclusão da conta.
- [ ] API em Workers, com banco D1. O app nunca acessa o banco direto nem leva credenciais da Cloudflare.
- [ ] Convites: só o Douglas, como administrador, gera, lista e cancela códigos, em Configurações. Proposta: cada código cria uma conta e vale 7 dias, com prazo ajustável.
- [ ] Guardar só o hash do código, gastá-lo na mesma operação que cria a conta e limitar as tentativas. Cancelar ou expirar um convite não afeta contas já criadas.
- [ ] Criar a conta do administrador na implantação, sem convite. Permitir que ele remova uma conta.
- [ ] Painel de administração dentro do app, visível só para o administrador e conferido também no servidor. Base: o do Sloth Note (`sloth-noter`, ADR 0057, `server/admin-routes.js` e `src/components/admin-dashboard.jsx`), reduzido a convites, contas e uso do plano gratuito da Cloudflare. Os convites de lá não expiram: acrescentar o prazo. Usar Worker e banco próprios, separados dos do Sloth Note.
- [ ] Isolar os dados por conta. Testar que uma conta não lê nem altera outra e que o cadastro é recusado sem código ou com código expirado, usado ou cancelado, inclusive com dois usos ao mesmo tempo.
- [ ] Avisar ao convidado, antes do cadastro, quais dados são enviados e que o Douglas administra o servidor.
- [ ] Conta opcional: sem ela, tudo continua funcionando neste PC.
- [ ] Enviar só o `perfil.db`. Os saves continuam na pasta escolhida pelo usuário.
- [ ] Juntar mudanças de vários PCs por registro e funcionar sem internet, enviando depois.
- [ ] Permitir baixar e apagar os dados da conta.

### 6. Interface focada no jogo

- [x] Mock navegável (`prototype/foco-no-jogo.html`, sem commit porque contém artes dos jogos).
- [ ] Aprovar o mock.
- [ ] Início e abertura do jogo; depois detalhes do jogo, Biblioteca e menu.
- [ ] Desenhar o que falta no mock: tema claro, janela estreita e conflito de saves.

## Tentativas que falharam

- Procurar os jogos da Epic em `ProgramData`: o launcher novo não usa mais essa pasta.

## Dúvidas abertas

- Depois do convite, como cada pessoa entra em outro PC e recupera o acesso: Google, link por e-mail ou senha?
- A Epic registra a conquista quando o jogo é aberto direto pelo executável?
- Hades: o catálogo do Ludusavi diz que a Epic guarda o save, mas o catálogo da Epic não cita a pasta. Conferir na prática.

## Próximo passo

Abrir um dos jogos ligados pela Epic, com a conta conectada, e conferir o passo 1. Em seguida, criar o banco local do perfil.
