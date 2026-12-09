<!--
Aero Blur
Copyright (C) 2026 ViniB19
SPDX-License-Identifier: GPL-3.0-or-later
-->

# Integração: Aero Blur e outras extensões (AeroTask em primeiro lugar)

Contrato **versão 2** (`coexist.version`). O Aero Blur é a **única** fonte do material de vidro.
Uma extensão não desenha blur: ela marca os widgets dela e o Aero Blur põe o vidro, com as
configurações que o usuário escolheu no Aero Blur, atualizadas na hora.

## 1. Causa real: por que o OSD de volume do AeroTask fica escuro e opaco

O Aero Blur não procura "qualquer popup". Cada elemento dele conhece um tipo de widget do
próprio GNOME Shell e coloca o vidro quando ele aparece:

| Elemento do Aero Blur | Como encontra o widget |
| --- | --- |
| Configurações rápidas, calendário, menus | gancho em `PopupMenu.PopupMenu.prototype.open` → `menu.box` |
| OSD (volume, brilho) | gancho em `OsdWindow.OsdWindow.prototype.show` → `osd._hbox` |
| Notificações, Alt+Tab, diálogos… | ganchos parecidos em cada classe do Shell |

No AeroTask:

- **Menus, painel do relógio, alertas, central de controle:** são `PopupMenu` (`AeroTaskMenu`,
  `CascadeMenu`) ou o próprio painel de configurações rápidas do GNOME. Passam por `open()`, então o
  gancho do Aero Blur os encontra, e eles já têm o vidro.
- **O HUD do centro da tela** (volume, brilho, luz do teclado, Caps Lock, "Manter Tela Ligada", os
  avisos das configurações rápidas): `lib/osdOverride.js` substitui `Main.osdWindowManager.show`,
  `showAll` e `showOne` e manda tudo para `lib/osdHud.js`. Este desenha numa caixa própria
  (`lib/centerHud.js`: um `St.BoxLayout` com a classe `aerotask-hud`, posto direto em `Main.uiGroup`).
  O `OsdWindow` do GNOME nunca chega a ser mostrado, então o gancho do Aero Blur nunca dispara. A
  caixa fica com o fundo do CSS do AeroTask (`stylesheet.css`, `.aerotask-hud`):
  `background-color: rgba(30, 30, 33, 0.86)`, a "caixa escura e opaca".
- **Dica da bateria** (`lib/farol/batteryIcon.js`, `addTopChrome`): pelo mesmo motivo, também
  fica sem vidro.

Não é um defeito de nenhum dos dois: o Aero Blur não tinha como saber que aquela caixa é um popup.
O contrato abaixo resolve isso de forma geral, para todos os popups atuais e futuros.

## 2. O contrato

### Pedir o vidro: `aero-blur-surface`

```js
const box = new St.BoxLayout({style_class: 'aerotask-hud aero-blur-surface aero-blur-kind-osd'});
Main.uiGroup.add_child(box);
```

- `aero-blur-surface`: este widget é um popup e deve ganhar o vidro do Aero Blur.
- `aero-blur-kind-<elemento>` (opcional): de qual elemento do Aero Blur ele herda **tudo**: estilo
  (preset, intensidade, tint, liquid glass, borda, sombra, véu de leitura), modo estático ou
  dinâmico, raio dos cantos e o liga/desliga. Sem esta classe vale `menus` ("Outros menus").
  Tipos aceitos (`coexist.kinds`): `quick-settings`, `quick-settings-submenus`, `calendar`,
  `calendar-messages`, `panel-menus`, `menus`, `notifications`, `osd`, `switchers`,
  `workspace-switcher`, `dialogs`, `candidates`, `resize-popup`.
- `aero-blur-radius-theme` (opcional): usa o `border-radius` do CSS do próprio widget, em vez do raio
  configurado no Aero Blur para aquele tipo. Use só quando o desenho do conteúdo depende do raio.

Com o Aero Blur ligado, o fundo, a borda e a sombra do CSS do widget são escondidos (estilo em
linha), e o vidro ocupa o lugar deles. Sem o Aero Blur, ou com aquele tipo desligado nele, o
widget volta ao próprio CSS. Por isso **mantenha o fundo do CSS**: ele é o visual sem o Aero Blur.

### Onde o Aero Blur procura

- em tudo o que entra em `Main.uiGroup` (direto ou dentro de um contêiner posto lá; é onde
  `Main.layoutManager.addChrome` e `addTopChrome` põem as coisas) e em
  `Main.layoutManager.modalDialogGroup`, um quadro depois de entrar (dá tempo de montar o conteúdo);
- em tudo o que já está lá quando o Aero Blur liga;
- num widget entregue por `coexist.surface(actor)`: para widgets fora desses grupos, ou que ganham a
  classe depois de já estarem na tela.

Depois de encontrado, o widget é acompanhado: tirar `aero-blur-surface` remove o vidro, pôr de novo o
devolve, trocar `aero-blur-kind-*` troca o visual, e destruir o widget não deixa nada para trás.

### Não pôr vidro: `aero-blur-skip`

Continua valendo (versão 1): com `aero-blur-skip` num widget, o Aero Blur não põe vidro nele, nem
por um elemento próprio nem pelo contrato. Só faz sentido onde a extensão desenha o próprio
material, o que este contrato quer evitar (veja a seção 4).

### O que o Aero Blur publica (só leitura)

```js
const aero = Main.extensionManager.lookup('aero-blur@bispov19')?.stateObj?.coexist;
aero?.version           // 2
aero?.surfaceClass      // 'aero-blur-surface'
aero?.kindPrefix        // 'aero-blur-kind-'
aero?.radiusThemeClass  // 'aero-blur-radius-theme'
aero?.kinds             // os tipos aceitos
aero?.surface(actor)    // entrega um widget (pode chamar mais de uma vez)
aero?.skipClass         // 'aero-blur-skip'
aero?.glassClass        // 'aero-blur-glass': o widget está com o vidro do Aero Blur agora
```

Use sempre `?.`: com o Aero Blur desligado, `coexist` não existe, e as classes não fazem nada.

## 3. Comportamento garantido pelo Aero Blur

- **Configurações em tempo real:** o widget é tratado exatamente como o elemento do tipo dele. Mudar
  o estilo, o modo, o raio ou desligar o tipo no Aero Blur muda o popup na hora.
- **Animação:** o vidro é um efeito do próprio widget e é desenhado junto com ele. Ele acompanha a
  opacidade, a escala e a posição em cada quadro, inclusive durante `ease()`. No modo dinâmico, o
  desfoque "embaça" junto com o fade de entrada. O formato arredondado e o contorno suave saem do
  shader, então não sobra fundo quadrado atrás dos cantos. O desfoque guardado só é reaproveitado
  quando posição e tamanho não mudaram, então não há rastro.
- **Ordem de ativação:** qualquer uma. Widget criado antes do Aero Blur é encontrado na varredura
  inicial; criado depois, quando entra no grupo. Desligar o Aero Blur devolve o estilo original.
  Desligar a outra extensão destrói o widget, e o Aero Blur esquece dele.
- **Leve:** só há trabalho quando um widget entra num dos grupos (um quadro depois, uma vez) e
  quando ele é desenhado. Parado, um popup estático só lê um wallpaper desfocado guardado; um
  dinâmico reaproveita o desfoque enquanto nada atrás muda.

## 3b. Animações (para quem cria popups)

Não há chamada a fazer. Anime o próprio widget (ou um pai dele) como o GNOME faz, com `ease()` em
`opacity`, `scale_x`/`scale_y` e `translation_x`/`translation_y`, e o vidro acompanha em cada quadro:

- **Intensidade junto com a opacidade:** o vidro aparece e some com a opacidade do widget; o raio do
  desfoque fica fixo, então o desfoque não é refeito durante o fade.
- **Um desfoque por abertura:** enquanto o widget se move, cresce ou faz fade, o desfoque é feito uma
  vez para uma área um pouco maior que ele, e os quadros seguintes usam a parte certa dela, enquanto
  o que está atrás não muda. Reabrir sobre a mesma tela não desfoca de novo.
- **Sem realocação:** os buffers só crescem, em degraus, e nunca são refeitos a cada quadro.
- Para abrir e fechar rápido, chame `remove_all_transitions()` (ou deixe o `ease()` substituir as
  transições) antes de começar a nova: o vidro não guarda estado da animação.
- As durações do `ease()` já seguem "reduzir animações" e o fator de lentidão do GNOME.

## 4. O que o AeroTask precisa mudar

Nada disso foi alterado no AeroTask ainda.

1. **HUD do centro (`lib/centerHud.js`)**: incluir as classes na caixa:
   ```js
   style_class: `aerotask-hud ${styleClass} aero-blur-surface aero-blur-kind-osd`,
   ```
   Isso cobre volume, brilho, luz do teclado, Caps Lock, "Manter Tela Ligada" e os avisos das
   configurações rápidas, todos usando o estilo de OSD do Aero Blur. Se o conteúdo do HUD depender
   do raio de 24 px, acrescente também `aero-blur-radius-theme`. Opcional: guarde em uma linha de
   CSS (`.aerotask-hud.aero-blur-glass`) qualquer ajuste de cor de texto que dependa do vidro.
2. **Dica da bateria (`lib/farol/batteryIcon.js`)**: `style_class: 'aerotask-battery-tooltip
   aero-blur-surface aero-blur-kind-menus'`, se ela deve ser vidro como os menus.
3. **Popups futuros**: qualquer caixa nova que não seja um `PopupMenu` ganha as duas classes acima
   (escolhendo o tipo). Um `PopupMenu` não precisa de nada.
4. **Material próprio que ainda existe** (o requisito 1 pede que ele saia):
   - o estilo de barra "Vidro" (`lib/panelLook.js`, `GlassBackground`: cópia do papel de parede com
     `Shell.BlurEffect`);
   - a forma do Farol (`lib/farol/surface.js`, com `farol-menus`).

   Proposta: com o Aero Blur ativo (`coexist` existe), o estilo "Vidro" não cria `GlassBackground` e
   tira `aero-blur-skip` da barra, para o elemento "Barra superior" do Aero Blur desenhar o vidro.
   Os menus no estilo Farol deixam de ter desfoque próprio: a forma desenha só o contorno com os
   ombros e a tinta, e o vidro vem do Aero Blur (`aero-blur-surface aero-blur-kind-panel-menus` na
   caixa, sem `aero-blur-skip`). Sem o Aero Blur, os dois continuam como hoje.
   **Decidido em 2026-12-07 (pedido do usuário):** a barra superior é sempre do AeroTask. Em todos os
   estilos dele (Transparente, Padrão GNOME, Vidro, Liquid Glass, Blur padrão) ele põe `aero-blur-skip`
   em `Main.panel`, e o elemento "Barra superior" do Aero Blur não põe vidro nela. O resto do Shell
   (menus, dock, centro de controle, notificações, Visão Geral) continua com o Aero Blur.
5. **`_applyAppearance` (`lib/popup.js`)**: já não mexe em caixas com `aero-blur-glass`. Nada a
   mudar.
6. **Teste**: no repositório do Aero Blur, `scripts/test-siblings.sh` já põe as classes do item 1 no
   HUD real do AeroTask, mostra um aviso de volume e confere o vidro, inclusive depois de desligar e
   ligar o Aero Blur. Depois da mudança no AeroTask, esse teste continua valendo sem ajustes.

## 5. O que mudou no Aero Blur para este contrato

- `lib/surfaces.js` (`SurfaceWatcher`): encontra e acompanha os widgets com `aero-blur-surface` e os
  entrega ao elemento do tipo deles. Quando um elemento liga ou desliga, as superfícies dele ganham
  ou perdem o vidro.
- `lib/elements/base.js`: um widget nunca recebe dois vidros do Aero Blur.
- `lib/render/glassEffect.js`: a sombra passou a ser desenhada **depois** do vidro. Antes, o vidro
  dinâmico copiava a tela já com a sombra do próprio popup, e o desfoque puxava essa sombra para
  dentro da borda. Isso escurecia a borda sobre janelas claras, a "mancha" na borda esquerda das
  configurações rápidas.
- `lib/looks.js`: os estilos prontos que ainda tinham uma sombra grande (50 px) ganharam a sombra
  pequena e leve do estilo Padrão. As configurações rápidas ficam encostadas na borda direita da
  tela, então a sombra grande só aparecia do lado esquerdo, como uma faixa cinza sobre janelas
  claras.
- Testes: `tests/shell/aero-blur-test@local/extension.js` (seção "the surface contract") e
  `siblings.js` (HUD real do AeroTask).
