# Changelog

Formato baseado no [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). As versões seguem o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [5.2.1] - 2026-11-28

### Alterado
- Capturas de tela da instalação e do README atualizadas para a versão com Guitarra e Violão.
- Imagens comprimidas sem perda (capturas e ícones cerca de 40% menores) e sem cópias repetidas no repositório.

### Removido
- Código de download usado só nos protótipos; o app baixa gravações e configurações pelo navegador.

## [5.2.0] - 2026-11-28

### Adicionado
- Modo Guitarra e modo Violão, escolhidos no topo da tela (Melodia, Guitarra, Violão).
- Cordas com modelagem física (Karplus-Strong) num AudioWorklet, com timbres Limpa e Drive na guitarra e Nylon e Aço no violão.
- Batida para baixo no RT e para cima no LT, com a força vinda da velocidade do gatilho; dedilhado em A, X, B e Y; forma aguda no RB; abafar com o stick direito e com o R3.
- Formas de acorde reais no braço (abertas e com pestana) e o diagrama da forma no painel Harmonia.
- Na tela, sem controle: seis cordas para tocar passando o dedo.
- Teste de unidade das formas de acorde em Node, também no GitHub Actions.

### Alterado
- Modo música: as diagonais do stick voltam a ter acordes, com outros acordes do tom para improvisar. Os acordes da música continuam em ↑ → ↓ ← com setores mais largos.
- Celular deitado: a barra mostra só a luz de conexão, para o andamento e o estilo caberem inteiros.

### Corrigido
- Nenhum elemento da barra superior alarga mais a página; os ícones da direita não encolhem mais.
- O aviso de versão nova também aparece quando a atualização ainda estava baixando ao abrir o app.

## [5.1.1] - 2026-11-28

### Corrigido
- Barra superior esticada no computador logo depois da atualização para a 5.1.0. O service worker da versão anterior entregava o HTML novo com o CSS antigo do cache, e o HTML dependia de uma regra nova do CSS. Agora o layout da página não depende do CSS de nenhuma versão.
- O aviso "Nova versão disponível" sumia em poucos segundos e não voltava. Agora a versão nova aparece como botão "Atualizar" na barra, a cada abertura, até ser aplicada.

### Alterado
- O app procura versão nova sempre que volta para a frente da tela.

## [5.1.0] - 2026-11-27

### Adicionado
- Modo música com predefinições do Aloboi (Want To Love e Give Me More): tom, andamento, acordes e timbres; a Jam segue a ordem da música.
- Estilo de ritmo Eletrônico.
- Controle na tela para tocar sem controle: notas com fôlego pela altura do dedo e curva pelo arraste, acordes, bateria e oitava.
- Instruções de pareamento de controle para Android, iPhone e computador.
- Sensibilidade dos gatilhos, com detecção de gatilho analógico ou digital e medidor ao vivo.
- Botão de instalar o app e painel App nos ajustes.
- Content-Security-Policy em produção.
- Testes automáticos no GitHub Actions e Dependabot.

### Alterado
- O app abre pelo cache da versão instalada; a versão nova chega com o aviso "Nova versão disponível".
- Módulos JavaScript carregados em paralelo.
- Manifesto com orientação livre e capturas de tela para a instalação.
- A tela não apaga durante o uso e, no iPhone, o som sai mesmo no modo silencioso.

### Removido
- Arquivo `.patch` que tinha entrado na raiz do repositório.

## [5.0.1] - 2026-11-27

### Corrigido
- CSS movido para `css/app.css`, para o cache da versão anterior não servir o estilo antigo.

## [5.0.0] - 2026-11-27

### Alterado
- Controle em 3D substituído por um esquema técnico em SVG, ligado ao estado real do controle.
- Interface refeita para desktop, tablet e celular.
- Código separado em módulos com responsabilidade única e barramento de eventos.

### Removido
- three.js e a vista 3D.

## [4.0.0] - 2026-11-27

### Adicionado
- PWA para o Cloudflare Pages: manifesto, ícones, service worker e `_headers`.
- Mixer com volume, mudo, reverb e eco por canal.
- Timbres de solo, harmonia, baixo e bateria novos, com condução de vozes.
