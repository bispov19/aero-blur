<p align="center"><img src="icons/aero-blur-logo.svg" width="128" alt="Aero Blur icon"></p>

# Aero Blur

**Frosted glass for GNOME Shell: static and light by default, dynamic and liquid when you want. Rounded corners without leaks in both modes.**

| Liquid Glass on the whole desktop | Styles, with a desktop preview |
| --- | --- |
| ![The Liquid Glass style on the top bar, a notification and quick settings](store/screenshots/01-liquid-glass.png) | ![Styles: pick where, click a style and see it on a desktop preview](store/screenshots/02-styles.png) |

| Overview on the cached blur |
| --- |
| ![The Overview on the cached, blurred wallpaper](store/screenshots/03-overview.png) |

## Description

Aero Blur puts frosted glass on GNOME Shell's own surfaces: the top bar, the dash and docks such as Dash to Dock, Dash to Panel's bars, GNOME's window list, quick settings, the calendar, top bar menus and other Shell menus, notification banners, on-screen displays, the Alt+Tab and workspace switchers, dialogs, the Overview background, app folders, the lock screen and the screenshot tool. App windows and the menus inside apps are never blurred.

Pick a ready-made style (Liquid Glass, Glass, Simple blur, Acrylic, Dark frosted or Mist) for the popups, the dock, the bars, the screens or everything, after seeing it on a desktop preview. By default the glass is static: each monitor's wallpaper is blurred once and kept in a cache, and every element draws its own piece of it. Nothing is redrawn while nothing changes. Any element can switch to the dynamic mode, which blurs whatever is behind it and keeps its blur while nothing behind changes. Both modes cut rounded corners with a soft edge. Styles can be global, presets (with ready-made looks, and one for the light and one for the dark style) or per element, and the preferences show live previews.

---

## Em português

Vidro fosco para as superfícies do próprio GNOME Shell, com **blur estático em cache** por padrão (leve) e **modo dinâmico** opcional por elemento (com rastreamento de dano), **cantos arredondados sem vazamento nos dois modos**, **liquid glass**, modos de mistura, texto legível, presets com visuais prontos e **configurações com prévias ao vivo**. Código próprio, escrito a partir da documentação do GNOME, GJS, Mutter e Clutter.

| Liquid Glass | Vidro (padrão) | Blur simples |
| --- | --- | --- |
| ![Configurações rápidas no estilo Liquid Glass](docs/screenshots/look-liquid.png) | ![Configurações rápidas no estilo Vidro](docs/screenshots/look-glass.png) | ![Configurações rápidas no estilo Blur simples](docs/screenshots/look-simple.png) |

| Estático | Dinâmico | Liquid glass |
| --- | --- | --- |
| ![Configurações rápidas no modo estático](docs/screenshots/quick-settings-static.png) | ![Configurações rápidas no modo dinâmico, com a janela desfocada atrás](docs/screenshots/quick-settings-dynamic.png) | ![Configurações rápidas com liquid glass](docs/screenshots/quick-settings-liquid.png) |

| Calendário | Diálogo | Tela de bloqueio |
| --- | --- | --- |
| ![Calendário com vidro](docs/screenshots/calendar.png) | ![Diálogo com vidro e sombra](docs/screenshots/dialog.png) | ![Tela de bloqueio com o vidro do Aero Blur](docs/screenshots/lockscreen.png) |

| Estilos (prévia da área de trabalho) | Aparência (prévia ao vivo) | Elementos (cartões de modo) |
| --- | --- | --- |
| ![Página Estilos](docs/screenshots/styles.png) | ![Página Aparência](docs/screenshots/preferences.png) | ![Página Elementos](docs/screenshots/elements.png) |

| Presets | Comportamento | Sobre |
| --- | --- | --- |
| ![Página Presets](docs/screenshots/presets.png) | ![Página Comportamento](docs/screenshots/behavior.png) | ![Página Sobre](docs/screenshots/about.png) |

## Recursos

**Estilos prontos** (página Estilos, a primeira das preferências)
- **Padrão** (o estilo inicial): um desfoque moderado do que está atrás, escurecido, com um véu translúcido nos popups — o tom do Blur my Shell, escrito do zero para o Aero Blur.
- **Liquid Glass:** no estilo do liquid glass do macOS: transparente, sem véu nem tom branco, com pouco desfoque, a borda curvando o que está atrás como uma lente (com uma leve separação de cores) e a luz numa linha fina bem na borda, mais forte nos lados virados para a luz. Só escurece onde o que está atrás é claro demais para o texto. Recomenda o modo dinâmico, para as janelas de trás aparecerem no vidro.
- **Vidro:** vidro fosco claro, com um véu branco e borda iluminada.
- **Blur simples:** só o desfoque, transparente: no modo dinâmico as janelas de trás aparecem desfocadas, só um pouco escurecidas (brilho de 85%), sem cor, sombra, borda nem brilho.
- **Acrílico:** desfoque forte, tom cinza e granulado visível.
- **Fosco escuro:** vidro escuro e discreto (o visual das primeiras versões).
- **Névoa:** muito desfocado, claro e leitoso.

Cada estilo é completo, inclusive o **véu de leitura** dos popups: uma camada translúcida (escura no estilo escuro do GNOME, clara no claro) que **engrossa sozinha sobre janelas claras**. O Shell mede o brilho do que está atrás do popup e ajusta o véu para o texto continuar legível sobre qualquer janela, de forma contínua; sobre fundos escuros o vidro continua transparente. O teste do Shell abre uma janela totalmente branca atrás das configurações rápidas e confere todos os estilos. Na página **Estilos** você escolhe **onde** (popups, dock, barras, telas ou tudo), **clica num estilo** e vê na hora numa **prévia da área de trabalho inteira** (barra, dock, popup e notificação, com o lugar escolhido contornado), escolhe **estático ou dinâmico** e aplica. O estilo aplicado vira um preset, que dá para ajustar depois na página Presets.

**Onde o vidro aparece** (cada um com liga/desliga próprio)
- **Barras e docks:** barra superior (e as barras do Dash to Panel), dash da Visão geral e docks como o Dash to Dock, lista de janelas do GNOME e teclado na tela.
- **Popups:** configurações rápidas e os submenus delas (Wi-Fi, Bluetooth…), calendário e os cartões de notificação dentro dele, menus da barra superior, outros menus do Shell, avisos de notificação, indicadores na tela (volume, brilho), alternadores Alt+Tab, alternador de áreas de trabalho, diálogos do Shell (e a tela escurecida atrás deles), candidatos do método de entrada e o aviso de redimensionar janela.
- **Telas:** fundo da Visão geral (com raio próprio para as áreas de trabalho, os mesmos cantos arredondados em qualquer tamanho, inclusive nas miniaturas da grade de apps), pastas de apps (seguem o estilo dos popups: a pasta aberta desfoca a grade atrás dela, que fica desfocada na tela inteira, e os blocos das pastas na grade viram vidro arredondado), tela de bloqueio, ferramenta de captura de tela e o fundo do **Coverflow Alt-Tab** (extensão).
- **Nunca** em janelas de aplicativos nem nos menus internos dos apps.

**Modos**
- **Estático (padrão nas barras, no dock e nas telas):** o papel de parede de cada monitor é desfocado **uma vez** e guardado em cache, e cada elemento desenha o seu pedaço. Só é refeito quando mudam o papel de parede, um monitor, a escala ou uma configuração. O desfoque é o mesmo do modo dinâmico, então uma intensidade fica igual nos dois modos.
- **Pastas de apps:** o grid atrás de uma pasta não se mexe enquanto ela está aberta, então ele é desfocado **uma vez** quando a pasta começa a abrir (uma imagem nova a cada abertura). O vidro da própria pasta usa essa mesma imagem. Nenhum desfoque roda enquanto a pasta cresce, troca de página, fica aberta ou fecha. A abertura (300 ms) e o fechamento (240 ms), com curva suave (ease-out cúbica), seguem um relógio só: a opacidade da pasta conduz o crossfade do grid nítido para o desfocado, a sombra e o escurecimento. Isso respeita o "reduzir animações" do GNOME. Ao entrar na Visão geral, o fundo desfocado aparece junto com ela.
- **Popups que abrem e fecham:** enquanto um vidro dinâmico se move, cresce ou faz fade, o desfoque é feito uma vez para uma área um pouco maior que ele e reaproveitado nos quadros seguintes. Os buffers só crescem, então nada é realocado a cada quadro, e o raio fica fixo durante o fade. Abrir as configurações rápidas, o calendário ou o OSD custa um desfoque, e reabrir sobre a mesma tela não custa nenhum.
- **Dinâmico (padrão nos popups, opcional nos outros):** desfoca o que está atrás, inclusive janelas. Com **rastreamento de dano**: enquanto nada atrás mudou e só o conteúdo do próprio popup é redesenhado (um controle deslizante, um relógio), o blur guardado é reaproveitado. Se o popup for desenhado fora da tela por um instante (animações, escurecimento), também usa o blur guardado em vez de piscar para o estático. Ao abrir, o vidro "embaça" junto com o fade.

**Aparência**
- Cantos arredondados com borda suavizada nos **dois modos**, com **raio e cantos (todos, só os de cima, só os de baixo) por elemento**.
- Intensidade do desfoque, brilho, **contraste**, **saturação**, cor e força da tonalidade com **modo de mistura** (normal, multiplicar, tela, sobrepor, luz suave), ruído, opacidade e pixelização, com a **ordem dos efeitos de cor** escolhida por você.
- **Liquid glass** (desligado por padrão): refração, largura do bisel, formato da curva, espessura, luz na borda com direção e largura, luz dos dois lados, brilho especular, sombra e brilho colorido na borda.
- **Borda** fina e clara, **sombra** pequena e suave, **degradê** na barra superior e na lista de janelas, opção de **manter o fundo do tema** por cima do vidro.
- **Imagem própria** como fundo de cada popup, com encaixe (cobrir, esticar, repetir) e força da mistura com o blur.

**Comportamento**
- **Texto legível:** no estilo escuro o vidro nunca fica claro demais, no claro nunca escuro demais (pixel a pixel, no shader).
- **Barra superior que reage a janelas:** fica sólida quando uma janela encosta, ou só mostra o vidro nessa hora; opção de manter o vidro na Visão geral.
- **Estilo claro e escuro:** um preset para cada estilo do sistema, trocado sozinho.
- **Economia de energia:** no modo de economia, manter tudo, ficar só com o vidro estático (padrão) ou tirar o vidro.
- **Salvar e carregar** todas as configurações num arquivo de texto.
- **Mensagens detalhadas** opcionais no log, para solução de problemas.
- **Migração de configurações** entre versões.

**Configurações com prévias**
- Página **Aparência** com uma **prévia ao vivo** (o seu papel de parede, uma janela de exemplo e o vidro), com botões para ver como popup, barra, dock, notificação, OSD ou tela inteira, estático ou dinâmico, texto claro ou escuro.
- Página **Elementos**: cada elemento com o modo escolhido em **dois cartões de prévia** (Estático e Dinâmico, com o custo de cada um), raio, cantos, preset, imagem e estilo próprio.
- Página **Presets**: seis **visuais prontos** com prévia (Fosco, Cristal, Líquido, Névoa, Noite, Retrô), seus presets com miniatura, renomear, editar, duplicar, apagar, usar em todos os elementos, e os presets do estilo claro e escuro.
- Página **Comportamento**: economia de energia, texto legível (com prévias), salvar e carregar, mensagens detalhadas.
- Em **português e inglês**, com as abas embaixo e botão de **restaurar o padrão**.

## Desempenho

Medido com `scripts/perf.sh` num GNOME Shell 51 de teste na GPU desta máquina (Intel Iris Xe, i915), com as configurações rápidas abertas sobre uma janela. CPU = tempo do processo `gnome-shell`; GPU = tempo do motor de renderização informado pelo driver (`/proc/self/fdinfo`). Média de 8 s por linha.

| Configuração | Tela parada: CPU | Tela parada: GPU | Janela animada atrás: CPU | Janela animada atrás: GPU |
| --- | --- | --- | --- | --- |
| Aero Blur desligado | 0,6 % | 0,0 % | 6,4 % | 2,1 % |
| Estático (padrão) | 1,0 % | 0,0 % | 7,4 % | 2,2 % |
| Estático + liquid glass | 0,5 % | 0,0 % | 6,6 % | 2,8 % |
| Estático + pixelização | 0,4 % | 0,0 % | 6,5 % | 2,3 % |
| Dinâmico | 0,6 % | 0,0 % | 15,9 % | 6,5 % |
| Dinâmico + liquid glass | 0,4 % | 0,0 % | 14,4 % | 6,8 % |

- **Tela parada:** nada é redesenhado, em nenhum modo (GPU 0,0 %; a CPU fica no ruído de medição).
- **Estático:** praticamente igual a desligado, mesmo com algo animando atrás.
- **Dinâmico:** custa mais só enquanto o que está atrás muda a cada quadro (é por isso que é opcional e vem com aviso). Quando só o conteúdo do popup muda, o rastreamento de dano reaproveita o blur guardado (o teste do Shell confere).
- No **modo de economia de energia**, por padrão, o dinâmico e o liquid glass pausam sozinhos.

## Compatibilidade

- GNOME Shell 51 (Fedora 45, Wayland), testado.
- Um ou dois monitores; escala fracionária (os tamanhos seguem a escala de cada tela), testada em 133 % com 2240×1400.
- **Dash to Dock** e **Dash to Panel**: o vidro vai na doca e nas barras deles; testado com Dash to Dock 111 e Dash to Panel 74.
- **Hide Top Bar** (testado com a versão 129): o vidro acompanha a barra quando ela se esconde.
- **Coverflow Alt-Tab** (testado com a versão 92): o fundo dele vira o vidro estático do Aero Blur.
- **Orla Dock** e **AeroTask** (do mesmo autor): funcionam lado a lado, testados juntos em qualquer ordem de ligar e desligar. A dock da Orla e as formas de vidro do AeroTask continuam com o vidro próprio; os menus da Orla e os menus comuns do AeroTask ganham o vidro do Aero Blur. Quando o AeroTask desenha a barra (estilos Transparente, Preto e Vidro) ou os menus no estilo Farol, ele avisa e o Aero Blur não põe um segundo vidro; no estilo GNOME da barra, o vidro do Aero Blur aparece nela. Veja [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md).
- **Outras extensões** podem pedir o vidro do Aero Blur para qualquer popup delas com a classe CSS `aero-blur-surface` (e o tipo, como `aero-blur-kind-osd`), seguindo as configurações do Aero Blur na hora; ou pedir que ele não ponha vidro com `aero-blur-skip`. Veja [INTEGRATION.md](INTEGRATION.md).
- **Blur my Shell**: testado com ele desativado. Com os dois ativos ao mesmo tempo, os mesmos elementos ficariam com dois desfoques.

## Instalação (a partir do código-fonte)

Dependências no Fedora:

```sh
sudo dnf install git glib2 gettext unzip
```

Clonar e instalar:

```sh
git clone https://github.com/bispov19/aero-blur.git ~/Projetos/aero-blur
cd ~/Projetos/aero-blur
./scripts/install.sh
```

No Wayland, o GNOME Shell só carrega uma extensão nova (ou uma atualização) depois de sair da sessão e entrar de novo. Depois disso:

```sh
gnome-extensions enable aero-blur@bispov19
```

Para abrir as preferências:

```sh
gnome-extensions prefs aero-blur@bispov19
```

## Desenvolvimento

| Script | O que faz |
| --- | --- |
| `scripts/install.sh` | Empacota e instala a extensão para o seu usuário |
| `scripts/pack.sh` | Gera `dist/aero-blur@bispov19.shell-extension.zip` só com os arquivos da extensão |
| `scripts/test-shell.sh` | Testa tudo num GNOME Shell sem janela (veja abaixo) |
| `scripts/test-prefs.sh` | Abre a janela de preferências nos temas claro e escuro, mexe nos controles e salva uma imagem de cada aba |
| `scripts/perf.sh` | Mede CPU e GPU com cada recurso ligado e desligado |
| `scripts/check.sh` | Confere cabeçalhos de autoria, APIs proibidas, schema, traduções e o conteúdo do pacote |
| `scripts/screenshots.sh` | Refaz as capturas (`store/screenshots/` em inglês, `docs/screenshots/` em português) |
| `scripts/update-po.sh` | Extrai os textos traduzíveis e atualiza `po/*.po` |
| `scripts/nested.sh` | Abre uma sessão GNOME de teste numa janela (`gnome-shell --devkit`, pacote `mutter-devkit`) |

### Testes

Os testes usam configurações próprias e temporárias, então não mudam as suas.

```sh
./scripts/test-shell.sh
```

Inicia um GNOME Shell sem janela, na GPU da máquina, com o pacote do Aero Blur, uma janela de teste colorida e a extensão de testes (`tests/shell/aero-blur-test@local`). Ela confere por dentro cada elemento (barra, dash, Visão geral, configurações rápidas, calendário, menus, notificações, OSD, Alt+Tab, áreas de trabalho, diálogos, captura de tela, pastas, lista de janelas e tela de bloqueio), os dois modos, o liquid glass e a pixelização, raio, presets e estilo próprio, valores inválidos, `monitors-changed`, e que `disable()` não deixa efeitos, atores, estilos nem desenho fora da tela trocado para trás, nem depois de cinco ciclos rápidos. Qualquer erro ou aviso vindo dos arquivos do Aero Blur no log também conta como falha.

```sh
AERO_TEST_MONITOR2=1280x1024 ./scripts/test-shell.sh
```

Com dois monitores. Para a compatibilidade com Dash to Dock e Dash to Panel, baixe os dois do extensions.gnome.org em pastas quaisquer e rode:

```sh
AERO_TEST_SCENARIO=compat AERO_TEST_EXTRA_DIRS="/pasta/dash-to-dock /pasta/dash-to-panel" ./scripts/test-shell.sh
```

O mesmo cenário aceita o Hide Top Bar e o Coverflow Alt-Tab. Eles só são carregados dentro do Shell de teste; nada é instalado no seu usuário.

```sh
./scripts/test-siblings.sh
```

Aero Blur com a Orla Dock e o AeroTask (as pastas `../orla-dock` e `../aerotask` ao lado desta, ou as cópias instaladas): um só vidro em cada superfície, o contrato `aero-blur-skip`, os menus da Orla, e ligar e desligar as três em várias ordens sem sobrar nada.

Logs da sessão principal:

```sh
journalctl -f -o cat /usr/bin/gnome-shell
```

### Organização do código

| Arquivo | Responsabilidade |
| --- | --- |
| `extension.js` | Ponto de entrada: liga e desliga cada elemento conforme as configurações e isola os erros de cada um |
| `lib/render/glassEffect.js` | O vidro: um `Clutter.Effect` que desenha sombra e vidro antes do próprio widget (estático e dinâmico) |
| `lib/render/shaders.js` | Os shaders: o vidro é montado na ordem de efeitos escolhida (cantos, brilho, contraste, saturação, tonalidade com mistura, ruído, pixelização, liquid glass, borda, degradê, texto legível), a sombra e o blur dinâmico |
| `lib/render/backdrops.js` | O cache do papel de parede desfocado (um por monitor e intensidade) e as imagens próprias |
| `lib/render/cachedBlur.js` | O desfoque guardado do modo estático e das imagens (o mesmo do dinâmico, feito uma vez) |
| `lib/render/gpu.js` | Peças de GPU comuns: buffers, pipelines de shader e o plano do desfoque |
| `lib/render/damage.js` | Rastreamento de dano: sabe quando o que está atrás do vidro pode ter mudado |
| `lib/migrate.js` | Atualiza configurações salvas por versões anteriores |
| `lib/log.js` | Mensagens detalhadas opcionais |
| `lib/glassHost.js` | Põe e tira o vidro de um widget, devolvendo o estilo e o desenho fora da tela originais |
| `lib/hooks.js` | Chamadas depois de métodos do Shell (popups que nascem ou abrem na hora), desfeitas no `disable()` |
| `lib/elements/` | Um arquivo por grupo: `bars.js` (barra, dash, docks, lista de janelas), `popups.js` e `screens.js` |
| `lib/style.js` | Chaves de estilo, elementos, presets e a resolução global → preset → estilo próprio |
| `prefs.js`, `prefs/` | Janela de preferências (GTK 4 + libadwaita), uma página por arquivo; `prefs/preview.js` desenha as prévias com o GTK |
| `tests/` | Testes automáticos e de desempenho (não entram no pacote) |
| `store/` | Ícone, descrição e capturas para o extensions.gnome.org |

## Limitações conhecidas

- **Captura de uma área ou janela com vidro dinâmico:** a ferramenta de captura do GNOME fotografa a tela inteira e depois recorta, e aí o vidro dinâmico sai certo. Programas que pedem ao Shell só um pedaço da tela recebem esse pedaço com o vidro estático.
- **Quando um popup dinâmico é desenhado fora da tela** antes de ter um blur guardado (o primeiro quadro de algumas animações), ele mostra o vidro estático nesse quadro.
- **As prévias das preferências** são desenhadas pelo GTK, não pelo Shell: parecidas, não idênticas (o liquid glass e o texto legível aparecem de forma aproximada).
- **O rastreamento de dano** acompanha janelas, áreas de trabalho, a Visão geral, o papel de parede e os monitores. Se outra extensão animar algo atrás de um popup dinâmico sem nada disso mudar, o blur pode ficar um quadro atrasado até o próximo redesenho.
- **Idiomas:** português e inglês. Outros idiomas precisam de tradutores.
- **GNOME 46 a 50:** não testado; a extensão declara só o GNOME 51.
- **Ao trocar o papel de parede**, o GNOME faz uma transição de cerca de 1 segundo; durante ela o cache é refeito a cada quadro e depois para.
- **Tela de bloqueio e Visão geral** só têm o modo estático: atrás delas não há nada além do papel de parede. Nelas o vidro mantém as cores do papel de parede (pode escurecer, nunca clarear nem tingir), para abrir a Visão geral ou a grade de apps não mudar as cores.
- **Janela de candidatos do método de entrada:** recebe o vidro só enquanto aparece (ela vive tanto quanto o Shell, e um efeito preso nela no desligamento derrubaria o Shell).
- A extensão usa detalhes internos do GNOME 51 (como `_bannerBin`, `_switcherList`, `_viewBox` e `_dialog`). Se uma versão futura mudar algum, só aquele elemento deixa de receber vidro (aviso no log); os outros continuam.

## Créditos / Credits

**Aero Blur** foi criado e é mantido por **ViniB19** — Desenvolvedor Web, autor e mantenedor — [github.com/bispov19](https://github.com/bispov19).
Repositório original: [github.com/bispov19/aero-blur](https://github.com/bispov19/aero-blur).

Todo o código, os shaders, o ícone, o logo e os textos são originais. O Aero Blur não copia, traduz nem adapta código, shaders, ícones, textos ou layout do Blur my Shell nem de outras extensões. Quem redistribuir ou modificar o projeto deve manter o aviso `Copyright (C) 2026 ViniB19`, os cabeçalhos dos arquivos, o arquivo [AUTHORS](AUTHORS) e o texto da [licença](LICENSE), como pede a GPL.

**Aero Blur** was created and is maintained by **ViniB19** — Web Developer, author and maintainer — [github.com/bispov19](https://github.com/bispov19).
Original repository: [github.com/bispov19/aero-blur](https://github.com/bispov19/aero-blur).

All code, shaders, the icon, the logo and the texts are original. Aero Blur does not copy, translate or adapt code, shaders, icons, texts or layout from Blur my Shell or any other extension. Anyone redistributing or modifying the project must keep the `Copyright (C) 2026 ViniB19` notice, the file headers, the [AUTHORS](AUTHORS) file and the [license](LICENSE) text, as the GPL requires.

## Licença / License

[GNU General Public License v3.0 or later](LICENSE) (GPL-3.0-or-later) — Copyright (C) 2026 ViniB19
