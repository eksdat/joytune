# JoyTune

Um controle de videogame vira instrumento musical, direto no navegador. O gatilho funciona como o sopro de um saxofone, o stick escolhe os acordes, o D-pad toca bateria, e baixo e acompanhamento entram sozinhos no ritmo. No modo Guitarra ou Violão, os gatilhos viram a palheta: a batida sai com as formas de acorde de verdade no braço.

![JoyTune: esquema do controle, harmonia e mixer](public/screenshots/desktop.png)

Roda inteiro no navegador, instala como app (PWA) e funciona offline depois da primeira visita. Sem controle, dá para tocar na própria tela do celular.

## Como este projeto foi feito

Neste projeto a maior parte do código foi escrita por IA. Prefiro deixar isso claro logo no começo.

A ideia, as decisões de produto e a arquitetura são minhas. Eu defini como o sistema se divide em camadas, o que cada camada pode e não pode fazer, e a regra que decide quando duas coisas competem: o tempo entre o dedo e o som vem antes de qualquer outra coisa. A IA implementou dentro dessas regras, e quando o resultado não ficava bom eu pedia para refazer.

O caminho até aqui, em versões:

1. **Referência e especificação.** A ideia veio de um vídeo do User Friendly tocando saxofone virtual com um DualSense no Ableton. Antes de qualquer código, pedi uma especificação completa: mapeamento dos botões, modelo de nota, metas de latência, riscos e fases.
2. **Primeiro protótipo.** Corrigi premissas erradas (no vídeo, inclinar o controle não muda o som, é só ergonomia) e adaptei ao controle que eu uso, um GameSir com pás traseiras.
3. **MVP.** A regra passou a ser: nenhum botão sem função e todo botão fazendo o que se espera dele. Entraram os testes automáticos com controle simulado.
4. **Qualquer controle.** Nem todo mundo tem controle de Xbox. Entraram a camada de normalização, a calibração para controles fora do padrão e a vista 3D com o layout de Xbox, PlayStation ou Nintendo.
5. **PWA.** Mixer com volume por instrumento, timbres mais ricos e empacotamento para o Cloudflare Pages.
6. **Interface de produto.** Tirei o controle em 3D e troquei por um esquema técnico em SVG, que só se mexe quando o controle de verdade se mexe. Escrevi um briefing de redesign (referência: softwares de áudio da Apple, sem cara de dashboard) e exigi auditoria e plano antes de qualquer código. A interface foi pensada para desktop, tablet e celular, não só encolhida.
7. **Celular.** Quis que qualquer pessoa conseguisse usar, com ou sem controle. Entraram o controle na tela, as instruções de pareamento no Android e no iPhone e a instalação como app.
8. **Guitarra e violão.** Quis tocar acordes como num violão. Entraram cordas com modelagem física rodando na thread de áudio, formas de acorde reais (as abertas e as com pestana que todo violonista conhece) e a batida pelos gatilhos, com a força vindo da velocidade do dedo.
9. **Som bom para todo mundo.** Medi a saída antes de mexer em timbre e achei o problema: o volume geral ficava depois do limitador, e o compressor do navegador ainda somava ganho por conta própria, então o som estourava. Escrevi um limitador próprio na thread de áudio, equilibrei os canais por medição e troquei os acordes por conjuntos pensados para quem não estuda harmonia. As músicas deram lugar a batidas genéricas, e a guitarra ganhou amplificador, pedais, capotraste e afinações.
10. **Ferramentas de quem toca.** Entraram o que o pessoal usa em app de música: metrônomo com contagem antes de gravar, looper com camadas no tempo do ritmo, troca de acorde que sempre cai no tempo e batida automática no violão. O looper roda num processador próprio na thread de áudio e começa no frame exato do compasso.

## Arquitetura

Não tem back-end, e isso foi uma decisão. O caminho crítico é controle → som, e um servidor nesse caminho só acrescentaria rede, custo e mais um lugar por onde dados podem vazar. Mesmo assim, organizei o app como um sistema: camadas com responsabilidade única e um dono para cada estado.

```mermaid
flowchart LR
  HW[Controle<br/>Gamepad API] --> POLL[Leitura<br/>~250 Hz]
  POLL --> HAL[Normalização<br/>controle virtual padrão]
  CAL[(Calibração<br/>por controle)] --> HAL
  HAL --> MAP[Mapeamento<br/>botão → ação]
  CFG[(Configuração)] --> MAP
  MAP --> STATE[Estado musical<br/>nota, acorde, fôlego]
  STATE --> ENG[Motor de áudio]
  SCHED[Agendador de ritmo<br/>relógio do áudio] --> ENG
  ENG --> MIX[Mixer<br/>4 canais e efeitos]
  MIX --> LIM[Compressor e limitador<br/>thread de áudio]
  LIM --> OUT[Saída de som]
  LIM --> REC[Gravação]
  STATE -. só leitura .-> UI[Interface em SVG<br/>60 quadros/s]
```

**Leitura separada da tela.** A Gamepad API não gera eventos de botão: é preciso perguntar o estado. A leitura roda num laço próprio, cerca de 250 vezes por segundo, independente do desenho da tela. É o mesmo raciocínio de um firmware: o hardware é lido no ritmo dele, e a interface só observa. Nos navegadores que avisam quando a entrada muda, esse aviso também dispara uma leitura.

**Camada de normalização.** Cada controle reporta botões e eixos de um jeito. No GameSir em modo não padrão, por exemplo, o D-pad chega como um único eixo (hat switch) com um valor para cada direção, e os gatilhos chegam como eixos que vão de −1 a 1. Tudo isso é convertido num controle virtual padrão de 17 botões e 4 eixos antes de chegar ao resto do sistema. Daí para frente, nenhum código sabe qual controle está ligado. Quando o navegador não reconhece o mapa, uma calibração de 21 passos aprende o controle e fica salva pelo identificador dele.

**Ações, não botões.** O mapeamento liga botões a ações (nota 1, fôlego, queda…), e o estado musical só conhece ações. Mudar a função de um botão é mudar uma tabela. Se o botão escolhido já tinha outra função, as duas trocam de lugar.

**O relógio é o do áudio.** O ritmo não depende do timer do JavaScript para soar no tempo, porque ele atrasa quando a página está ocupada. Um agendador acorda a cada 25 ms e marca as notas dos próximos 120 ms no relógio do `AudioContext`, que é preciso. O swing é calculado na posição de cada colcheia.

**A lógica não conhece a interface.** Cada camada é um módulo: estado do controle (`input.js`), mapeamento (`mapping.js`), estado musical (`music.js`), motor de áudio e ritmo (`audio.js`, `rhythm.js`). Nenhum deles importa código de interface. Quando algo muda, a lógica publica um evento num barramento (`bus.js`) e a interface decide como mostrar. Dá para trocar a interface inteira sem tocar no som, e foi o que aconteceu no redesign.

**Tempo real tem prioridade.** A versão anterior tinha um controle em 3D com three.js. Ele era mais de dois terços do que o app baixava e disputava o processador com a leitura do controle, então saiu. O esquema em SVG só escreve no documento quando um valor muda e não tem nenhuma animação própria: se o controle está parado, a tela está parada.

**Cordas na thread de áudio.** Guitarra e violão não são amostras gravadas: cada corda é uma linha de atraso do tamanho de um período da nota (Karplus-Strong estendido). O ruído da palhetada circula por ela e um filtro no laço tira os agudos a cada volta, como a corda real perde energia. Isso roda num `AudioWorklet`, fora da thread principal, então a leitura do controle e a tela não disputam processador com o som. A afinação usa um atraso fracionário (passa-tudo de primeira ordem) e fica a menos de 0,1 cent da nota certa; cada corda da batida é agendada no relógio do áudio, com precisão de amostra. As formas de acorde vêm de um módulo só de teoria (`fretboard.js`), sem nada de navegador, testado em Node contra as formas clássicas.

**A saída nunca estoura.** O fim da cadeia é um processador próprio na thread de áudio: um compressor suave que junta a mistura e um limitador que olha 5 ms à frente e baixa o volume antes do pico chegar, com teto de −1 dBFS. O volume geral fica antes dele, então subir o fader não distorce. Os compressores nativos do navegador somam ganho por conta própria; este não soma nada escondido. Os níveis de fábrica de cada canal foram acertados medindo o RMS de cada um no ritmo padrão.

**Zero dependências.** Sem framework e sem biblioteca: HTML, CSS e JavaScript com módulos nativos do navegador. Não tem passo de build, nada de terceiros para confiar ou manter atualizado, e o app inteiro funciona offline.

## Segurança e privacidade

Mesmo sem servidor, existe entrada não confiável: links e arquivos de configuração vindos de outras pessoas.

- Toda configuração importada passa por validação com lista branca: só campos conhecidos, com tipo e faixa conferidos. O resto é descartado, e nada vira código.
- Texto vindo de fora (inclusive o nome que o controle informa) entra na tela como texto, nunca como HTML.
- O arquivo `_headers` aplica cabeçalhos de segurança no Cloudflare: `nosniff`, política de referrer, `Permissions-Policy` liberando só o controle e bloqueio de enquadramento por outros sites.
- **Content-Security-Policy** no `_headers`: o navegador só executa scripts e estilos do próprio site, sem script inline, sem `eval` e sem plugins. Os testes rodam com a mesma política e falham se houver qualquer violação.
- Nenhum dado sai do navegador. Configuração e calibração ficam no `localStorage`, e as gravações ficam na memória até serem baixadas. O link de compartilhamento leva a configuração compactada depois do `#`, parte do endereço que o navegador não envia ao servidor.

## Como tocar

Mapeamento padrão, com nomes de controle Xbox. Todos os botões podem ser trocados em Ajustes → Botões, e o esquema na tela sempre mostra a função atual de cada um.

| Controle | Função |
|---|---|
| A, X, B, Y | Quatro notas, da mais grave para a mais aguda. Segure para tocar. |
| RT | Fôlego: mais pressão, mais força. Com ele apertado, a nota continua depois de soltar o botão. |
| RB | Oitava acima enquanto estiver apertado |
| Stick direito | Para os lados, curva a altura; para cima, vibrato; para baixo, som abafado |
| R3 | Queda: a nota cai e some |
| Stick esquerdo | Escolhe o acorde. As direções principais (↑ → ↓ ←) têm os quatro mais tocados e uma área maior; as diagonais, os vizinhos |
| LT | Sopra o acorde atual com o timbre de harmonia |
| L3 | Jam: ritmo com progressão de acordes automática |
| D-pad | Bumbo, caixa, chimbal e chimbal aberto |
| LB | Segundo banco da bateria: tom, palma, shaker e prato |
| View | Liga e desliga o ritmo |
| Menu | Troca o instrumento do solo |
| Botão central | Grava (ou View e Menu juntos) |

### Guitarra e violão

No topo da tela, **Melodia | Guitarra | Violão** troca o que você toca. O mapa de botões é o mesmo; o que muda é a função:

| Controle | Função |
|---|---|
| RT | Batida para baixo, do grave ao agudo. Puxe mais rápido para tocar mais forte. |
| LT | Batida para cima, nas quatro cordas mais agudas |
| Stick esquerdo | Escolhe o acorde. A forma dele no braço aparece no painel Harmonia. |
| A, X, B, Y | Dedilhado: bordão, 3ª, 2ª e 1ª corda (polegar, indicador, médio e anelar) |
| RB | Forma aguda: o mesmo acorde mais alto no braço, enquanto segura |
| Stick direito | Para os lados, curva a afinação; para cima, vibrato; para baixo, abafa com a mão |
| R3 | Abafa todas as cordas |
| Menu | Troca o timbre: Limpa e Drive na guitarra, Nylon e Aço no violão |

As formas são as que um violonista usaria: acordes abertos quando existem (C = x32010, G7 = 320001) e, nos outros, a forma com pestana mais perto do começo do braço (F = 133211, B♭m7 = x13121). Na tela, sem controle, as notas viram as seis cordas: passar o dedo toca cada corda que ele cruza, e quanto mais rápido, mais forte.

Em Ajustes → Guitarra (ou em **Ajustes da guitarra**, no painel Harmonia):

- **Amplificador:** ganho (quanto a guitarra distorce), graves, médios e agudos.
- **Pedais:** chorus e trêmolo, este no tempo do ritmo.
- **Capotraste:** da casa 1 à 7. O acorde que soa é o mesmo; muda a forma da mão, com mais cordas soltas.
- **Afinação:** padrão, meio tom abaixo ou Drop D (a 6ª corda em Ré, com o power chord de um dedo só).
- **Velocidade da batida:** quanto tempo a palheta leva para atravessar as cordas.

### Sensibilidade dos gatilhos

Em Ajustes → Controle → Gatilhos, o app descobre sozinho se os gatilhos do controle são analógicos (Xbox, PlayStation e a maioria dos GameSir) ou digitais, só liga e desliga (como o ZL e o ZR do Pro Controller da Nintendo).

- **Analógico:** sensibilidade (pede mais pressão ou reage a toque leve), zona morta (quanto do começo do curso é ignorado) e força máxima (em que ponto do curso o fôlego chega a 100%). Um medidor ao vivo mostra quanto você apertou e o fôlego que saiu.
- **Digital:** quanto fôlego sai ao apertar.

Sem controle, dá para tocar pelo teclado: J, K, L e Ç são as notas, Espaço é o fôlego, setas fazem a expressão, 1 a 8 escolhem o acorde (1 a 4 são os principais), P liga o ritmo, N o metrônomo e O grava uma camada no looper.

### Na tela, sem controle

Em **Tela**, ao lado do esquema, o celular vira o instrumento: quatro botões de nota, os acordes em cima e a bateria embaixo. Segure uma nota para tocar; quanto mais perto do topo do botão, mais forte; arraste para os lados para curvar a nota.

![Violão na tela do celular](public/screenshots/celular.png)

A tela não escreve no áudio por conta própria: ela alimenta um controle virtual que passa pelo mesmo caminho do controle físico. Por isso legato, fôlego, gravação e a faixa "Agora" funcionam igual nos dois.

### Acordes e batidas

Cada direção do stick tem uma função fixa. Girando no sentido horário pelas direções principais sai a progressão mais tocada do pop: I V vi IV nas escalas maiores (C, G, Am, F em Dó) e i ♭VI ♭III ♭VII nas menores (Am, F, C, G em Lá menor). As diagonais trazem os vizinhos mais usados e ficam mais apagadas no painel. Não há acorde diminuto: é o que mais soa "errado" para quem não estuda harmonia.

| Conjunto | Em Dó maior, de ↑ no sentido horário |
|---|---|
| Simples (padrão) | C, Em, G, Dm, Am, B♭, F, Fm |
| Com sétima | Cmaj7, Em7, G7, Dm7, Am7, B♭7, Fmaj7, Fm7 |
| Power chords | C5, E5, G5, D5, A5, B♭5, F5, A♭5 |

O conjunto fica no painel Harmonia, em **Acordes**. A posição de cada função é a mesma nos três, então a mão aprende uma vez só.

No seletor do topo estão as batidas: **Pop, Rock, Funk, Reggae, Hip-hop, House, Lo-fi, Bossa e Electro Swing**. Cada uma traz andamento, balanço, bateria, linha de baixo, acompanhamento e a sequência que a Jam toca, e escolhe os timbres que combinam com ela. Se preferir os timbres de antes, o aviso tem **Desfazer**.

### Ferramentas

- **Metrônomo:** botão ao lado do Tap (ou tecla N). Clica em cada tempo, com o primeiro do compasso mais forte, e não entra na gravação.
- **Contagem antes de gravar:** com o ritmo parado, Gravar dá um compasso de metrônomo e a gravação começa junto com o ritmo, no primeiro tempo. Dá para desligar em Ajustes → Som.
- **Trocar acorde no tempo:** com o ritmo tocando, o acorde escolhido no stick espera o próximo tempo e entra junto com a banda, mesmo com o dedo adiantado. O próximo acorde fica marcado no painel.
- **Batida automática (Guitarra e Violão):** com o ritmo tocando, segure o RT e a mão segue a batida do estilo (no Pop, para baixo e para cima). A pressão no gatilho dá a força.
- **Looper:** no mixer. Grava o que você toca, a partir do próximo compasso, em ciclos de 1, 2 ou 4 compassos, e sobrepõe até 8 camadas, com Desfazer e Limpar. Parar o ritmo para o loop; o ritmo de volta traz o loop alinhado ao primeiro tempo. Mudar o andamento apaga o loop, porque ele foi gravado no andamento anterior. Também dá para pôr um botão do controle em Ajustes → Botões (Looper: gravar camada) ou usar a tecla O.

## Rodar localmente

```sh
cd public
python3 -m http.server 8000
```

Abra `http://localhost:8000`. Abrir o `index.html` direto do disco não funciona, porque módulos JavaScript exigem um servidor.

## Testes

`tests/test_e2e.py` sobe um servidor local, abre o app num Chromium sem janela e simula um controle substituindo `navigator.getGamepads`. Mais de 180 testes conferem comportamento, não só se a página abriu:

- **Som:** medem o nível de áudio de cada canal do mixer para saber se a nota soou, se parou e se o mudo silenciou.
- **Esquema:** o botão apertado acende e apaga, o gatilho preenche na proporção da pressão, o stick acompanha o movimento e nada se mexe com o controle parado.
- **Telas:** oito tamanhos, do monitor grande ao celular deitado, sem rolagem lateral, com os controles essenciais visíveis e alvos de toque grandes o bastante.
- **Atualização:** o layout aguenta o HTML novo com o CSS da versão anterior (o que o cache de quem ainda não atualizou entrega), e a versão nova aparece como botão "Atualizar" até ser aplicada.
- **Saída:** com ritmo e sax no fôlego máximo, nenhum pico passa de −1 dBFS.
- **Ferramentas:** cliques do metrônomo no andamento, contagem de quatro tempos antes de gravar, acorde que espera o tempo, batida automática seguindo o padrão e a pressão do RT, e o looper gravando, somando, desfazendo, parando com o ritmo e voltando alinhado.
- **Acordes e batidas:** os três conjuntos em tom maior e menor, os setores largos das direções principais, a Jam tocando a sequência do estilo, os timbres que cada estilo escolhe, o Desfazer e a configuração antiga migrando sem perder mixer e botões.
- **Gatilhos:** detecção de gatilho analógico ou digital, sensibilidade, zona morta e fôlego fixo do gatilho digital valendo no som, não só no medidor.
- **Guitarra e violão:** a batida toca só as cordas da forma, na ordem certa, mais forte quando o gatilho é puxado mais rápido; dedilhado, forma aguda, abafar, troca de timbre, capotraste, afinação, amplificador, pedais e as cordas na tela.
- **Tela de toque:** a nota soa enquanto o dedo está no botão, o fôlego sobe com a altura do dedo, o arraste curva a nota e o modo fica lembrado.
- **O resto:** instruções certas para Android e iPhone, botão de instalar, calibração de um controle fora do padrão, troca de funções, gravação, link de compartilhamento, teclado e modo offline.

```sh
pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/test_e2e.py
node tests/test_fretboard.mjs
```

`tests/test_fretboard.mjs` confere as formas de acorde em Node, sem navegador: 56 formas clássicas, power chords, capotraste e as três afinações, e uma varredura de todos os acordes em todos os tons (só notas do acorde, fundamental no baixo, no máximo quatro casas de abertura).

O servidor dos testes (`tests/serve.py`) aplica as regras do `_headers`, como o Cloudflare faz, então os testes rodam com a política de segurança de produção. As capturas de tela de cada etapa ficam em `tests/out/`.

No GitHub, os testes rodam sozinhos a cada push na `main` e em cada pull request (`.github/workflows/e2e.yml`), e as capturas ficam anexadas à execução.

## Fluxo de trabalho

1. Cada mudança nasce numa branch (`feat/...`, `fix/...`), com commits no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/).
2. O push da branch gera uma prévia no Cloudflare Pages, com endereço próprio, para testar no celular antes de publicar.
3. O pull request roda os testes no GitHub. Com tudo verde, o merge na `main` publica em produção.
4. Cada versão ganha uma entrada no `CHANGELOG.md` e uma tag (`git tag v5.1.0`).

## Publicar no Cloudflare Pages

O que vai para o ar é só a pasta `public/`.

**Pelo painel:** Workers & Pages → Create → Pages → Upload assets. Dê um nome ao projeto e arraste a pasta `public` (ou um zip com o conteúdo dela).

**Pela linha de comando:**

```sh
npx wrangler pages deploy ./public --project-name joytune
```

**Com Git:** conecte o repositório no Cloudflare Pages, deixe o comando de build vazio e use `public` como diretório de saída. Um projeto criado por upload direto não pode ser convertido depois para Git, então escolha um dos dois caminhos desde o começo.

**Ao publicar uma versão nova,** troque `VERSION` em `public/sw.js` (ex.: `joytune-v5.1.1`) e `APP_VERSION` em `public/js/ui/install.js`. Se criar um arquivo novo, inclua ele na lista `SHELL` do `sw.js` e num `<link rel="modulepreload">` do `index.html`. O app abre pelo cache, na hora; a versão nova chega com o aviso "Nova versão disponível", que atualiza com um toque.

## Celular e instalação

- **Controle no celular:** Android e iPhone reconhecem controles Xbox, PlayStation e outros compatíveis por Bluetooth. Sem controle conectado, o app mostra como parear no aparelho que a pessoa está usando.
- **Instalar:** no Chrome e no Edge aparece o botão Instalar na barra de cima. No iPhone, Ajustes → App explica o caminho pelo Safari (Compartilhar → Adicionar à Tela de Início).
- **Abrir rápido:** o service worker serve o app inteiro do cache, e o HTML pede todos os módulos em paralelo.
- **Durante a música:** a tela não apaga enquanto o app está aberto (Screen Wake Lock), e no iPhone o som sai mesmo com o botão de silencioso ligado (Audio Session API, onde existir).

## Estrutura

```
public/                   o app publicado
  index.html              estrutura da tela
  css/app.css             identidade visual, tema claro e escuro, layouts por tamanho de tela
  js/
    main.js               liga as camadas e roda os dois laços (leitura e desenho)
    input.js              estado do controle: leitura, normalização, calibração, troca de funções
    mapping.js            ações e mapeamento padrão dos botões
    music.js              estado musical: nota, acorde, fôlego, expressão
    theory.js             escalas, acordes e condução de vozes
    audio.js, sounds.js   motor de áudio, canais e timbres
    rhythm.js             agendador do ritmo no relógio do áudio
    recorder.js           gravação
    config.js             configuração, validação e links de compartilhamento
    bus.js                barramento de eventos entre lógica e interface
    fretboard.js          braço do violão: formas de acorde (só teoria, roda também no Node)
    guitar.js             guitarra e violão: timbres, batida e dedilhado
    worklets/strings.js   as seis cordas, na thread de áudio
    worklets/master.js    compressor e limitador da saída, na thread de áudio
    worklets/looper.js    looper: camadas no tempo do ritmo, na thread de áudio
    ui/                   componentes visuais: esquema, controle na tela, harmonia, mixer, ajustes, instalação
  sw.js                   cache offline
  manifest.webmanifest    instalação como app
  _headers                cabeçalhos de cache e segurança do Cloudflare
  icons/, screenshots/    ícones e capturas (instalação e README)
tests/test_e2e.py         testes de ponta a ponta com controle simulado
tests/test_fretboard.mjs  testes das formas de acorde
tests/serve.py            servidor local que aplica o _headers, como o Cloudflare
.github/                  testes automáticos no GitHub e atualização de dependências
CHANGELOG.md              o que mudou em cada versão
```

## Limitações conhecidas

- Os sopros são sintetizados na hora (osciladores, filtros e formantes) e não chegam ao realismo de instrumentos com modelagem física, como os da SWAM. As cordas usam modelagem física, mas simples: sem ressonância entre as cordas e sem o corpo do violão medido.
- Em navegadores sem AudioWorklet, guitarra e violão tocam com um som mais simples.
- A latência mostrada em Ajustes → Som é uma estimativa a partir do que o navegador informa, não uma medição.
- Funciona melhor em Chrome e Edge. No Safari, a leitura de controles varia entre versões.

## Próximos passos

- Galeria de configurações compartilhadas, com um back-end pequeno (Cloudflare Workers e D1): validação no servidor, limite de requisições e nenhum dado pessoal guardado.
- Medir a latência real com o microfone, em vez de estimar.
- Uma versão embarcada: um controle físico com ESP32 falando BLE-MIDI, usando o mesmo modelo de nota.

## Créditos

- Inspiração: [vídeo do User Friendly](https://www.instagram.com/reel/DgGerUegMvs/) tocando instrumentos SWAM com um DualSense.
