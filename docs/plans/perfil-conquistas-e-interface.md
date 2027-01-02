# Plano: conquistas, perfil na pasta de sincronização e interface focada no jogo

Tipo: tarefa

## Objetivo

Não perder conquistas nem dados do usuário e deixar a interface mais limpa. Termina quando: os jogos de loja abrem pela loja, os demais têm conquistas acompanhadas no app, esses dados ficam na pasta de sincronização do usuário e valem em todos os PCs dele, e o Início segue o mock aprovado.

## Passos

### 1. Jogos ligados à loja

- [x] Ler os jogos do launcher novo da Epic (ADR 0017).
- [x] Ligar à Epic os 9 jogos da biblioteca do Douglas.
- [ ] Abrir um jogo pela Epic a partir do app e conferir: tempo de jogo, save e uma conquista registrada.
- [x] Avisar, na página do jogo, quando ele estiver instalado por uma loja e sem vínculo, com um botão para ligar.

### 2. Banco do perfil e junção entre PCs (ADR 0018)

- [x] Criar `perfil.db`, separado do `library.db`, com tempo de jogo por PC e itens por jogo.
- [x] Gravar um arquivo por PC em `SyncGameSave/perfil` e juntar os de todos, a cada minuto e depois de cada partida.
- [x] Mostrar o tempo somado na interface e o estado da junção em Configurações.
- [ ] Conferir com dois PCs reais e o OneDrive.

### 3. Conquistas de jogos sem loja

- [ ] Buscar a lista de conquistas na página pública da Steam (nome, descrição, ícone e raridade), sem precisar ter o jogo.
- [ ] Permitir marcar e desmarcar cada conquista, com a data, gravando em `itens` do perfil. Mostrar como "acompanhada por você", separada das oficiais.
- [x] Em jogos da Epic, não mostrar o progresso da conta Steam como se fosse o da Epic. O mesmo vale para jogos sem loja com zero conquistas.
- [ ] Pesquisar se dá para ler as conquistas da Epic.
- [ ] Depois: detectar pelo save, só nos jogos em que ele mostra claramente o que foi desbloqueado.

### 4. Ajuda com a pasta

- [ ] Sugerir o OneDrive quando a pasta dele existir no PC, no primeiro uso e em Configurações; as outras opções continuam iguais.
- [ ] Ao apontar uma pasta que já tem dados, mostrar o que foi encontrado: PCs, jogos e tempo de jogo.
- [x] Avisar quando os saves não saem deste PC (ADR 0021). A falta de novidades de outro PC não gera aviso: ele pode só estar desligado.
- [ ] Mostrar e permitir recuperar o valor anterior de um item trocado por outro PC (já fica em `itens_anteriores`).

### 5. Interface focada no jogo

- [x] Mock navegável (`prototype/foco-no-jogo.html`, sem commit porque contém artes dos jogos).
- [x] Mock aceito como ponto de partida em 2026-12-26, com liberdade para melhorar.
- [x] Início, página do jogo, Biblioteca, Conquistas e menu, com a origem de cada jogo e abas de plataforma (Q e E, LB e RB).
- [x] Tema claro, janela estreita e conflito de saves.
- [ ] Conferir com um controle físico.

## Descartado

- Conta, convites, painel de administração e banco na Cloudflare: em 2026-12-24, o Douglas preferiu que cada pessoa guarde os dados na própria pasta. Motivos no ADR 0018.

## Tentativas que falharam

- Procurar os jogos da Epic em `ProgramData`: o launcher novo não usa mais essa pasta.

## Dúvidas abertas

- A Epic registra a conquista quando o jogo é aberto direto pelo executável?
- Hades: o catálogo do Ludusavi diz que a Epic guarda o save, mas o catálogo da Epic não cita a pasta. Conferir na prática.

## Próximo passo

Abrir um dos jogos ligados pela Epic, com a conta conectada, e conferir o passo 1. Em seguida, as conquistas de jogos sem loja.
