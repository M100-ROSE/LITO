# LITO — drone controlado pela mão ✋🛩️

> **Homenagem a Lito Sousa**, do canal [**Aviões e Músicas**](https://www.youtube.com/@AvioesEMusicas) — que há anos ensina tanta gente a olhar para cima e entender o que voa.

**LITO** é um drone de brinquedo que você pilota com a **mão**, usando a webcam e visão computacional (MediaPipe Hands). O voo acontece em uma cena 3D simulada em Canvas 2D, com HUD de telemetria, bateria, som sintetizado dos motores e um modo alternativo para **mouse** e **teclado** — assim todo mundo consegue voar, mesmo sem câmera.

Tudo roda 100% no navegador: **nenhuma imagem sai do seu computador**.

---

## ✨ Funcionalidades

- 🖐️ **Controle por gestos** com rastreamento dos 21 pontos da mão (MediaPipe HandLandmarker):
  - **Pinça polegar + indicador** → acelerador (fechada desce, aberta sobe, meio aberta paira);
  - **Mão para os lados** → rolagem (esquerda/direita);
  - **Inclinação da mão** → frente/trás (com opção de inverter).
- 🎥 **Overlay ao vivo** na câmera: esqueleto da mão, pinça destacada e etiqueta do acelerador.
- 🚁 **Drone desenhado em vetor** com hélices girando, LEDs, banking, sombra no chão e o nome LITO no corpo.
- 🌄 **Cena de voo procedural**: céu com pôr do sol, montanhas, grade de chão em perspectiva, pista de pouso, faróis de navegação e nuvens.
- 📊 **Telemetria**: altitude, velocidade horizontal, velocidade vertical, bateria e estado do voo (EM SOLO, DECOLANDO, PAIRANDO, DESCIDA…).
- 🔋 **Bateria com pouso automático** e aviso de bateria baixa.
- 🛟 **Pouso seguro**: se a mão sumir da câmera por mais de ~0,4 s, o drone desce e pousa sozinho.
- 🔊 **Som do motor** gerado por WebAudio (sem arquivos de áudio), com botão para ligar/desligar.
- 🖱️ **Modo mouse** (automático se a câmera falhar) e **teclado** sempre disponível.
- 📱 Layout **responsivo**, com suporte a toque no palco.

---

## 🎮 Como pilotar

| Entrada | Ação |
| --- | --- |
| Pinça polegar + indicador (fechada) | Desce / pousa |
| Pinça meio aberta | Paira |
| Pinça aberta (mão aberta) | Sobe |
| Mão para a esquerda / direita | Vai para a esquerda / direita |
| Girar a mão (como um volante) | Frente / trás |
| `W` `A` `S` `D` ou setas | Direção |
| `Espaço` | Sobe |
| `Shift` | Desce |
| `R` | Reinicia o voo |
| Mouse (modo mouse) | Eixo X = direção, eixo Y = acelerador |

Dica: o vídeo é **espelhado** (como um espelho), então mover a mão para a sua direita move o drone para a direita na tela.

---

## 🚀 Como rodar

O projeto é estático (HTML + CSS + JS puro), sem build.

### Opção 1 — servidor local (recomendado para usar a câmera)

```powershell
# dentro da pasta LITO
python -m http.server 8080
# ou
npx serve .
```

Depois abra **http://localhost:8080**.

### Opção 2 — abrir o `index.html` direto

Funciona para o modo mouse/teclado. Para a **câmera**, alguns navegadores bloqueiam `getUserMedia` em `file://` — se for o caso, use a opção 1.

> Requisitos: navegador moderno (Chrome, Edge, Firefox ou Safari recentes) e internet para carregar o MediaPipe via CDN (`jsdelivr` + modelo do Google Storage). Se a CDN falhar, o app cai automaticamente no modo mouse.

---

## 🗂️ Estrutura

```
LITO/
├── index.html          # estrutura da página
├── css/
│   └── style.css       # tema escuro, HUD, painel e responsividade
├── js/
│   ├── audio.js        # som sintetizado do drone (WebAudio)
│   ├── hands.js        # MediaPipe HandLandmarker + gestos + overlay
│   ├── drone.js        # física, câmera, projeção e renderização da cena
│   └── main.js         # integração: câmera, mouse, teclado, HUD e loop
├── README.md
└── COMO-USAR.md
```

---

## 🧠 Como funciona (resumo)

1. **`hands.js`** carrega o `HandLandmarker` do MediaPipe via CDN e, a cada quadro do vídeo, devolve 21 pontos normalizados da mão.
2. Os gestos são derivados da geometria:
   - `openness` = distância polegar–indicador dividida pelo tamanho da mão (0 = pinça fechada, 1 = aberta);
   - `palm.x` → rolagem;
   - ângulo do vetor entre os nós do indicador e do mindinho → inclinação (frente/trás).
3. **`main.js`** suaviza os sinais, aplica zonas mortas e prioriza o teclado quando alguma tecla de voo está pressionada.
4. **`drone.js`** simula o movimento (acelerador → velocidade vertical, rolagem/inclinação → velocidade horizontal), atualiza a bateria, uma câmera perseguidora e projeta a cena em perspectiva pinhole no Canvas 2D.
5. **`audio.js`** gera um zumbido de motor com dois osciladores cuja frequência e volume acompanham o acelerador.

---

## 🎁 Homenagem

Este projeto existe por causa do **Lito Sousa**. Quem acompanha o *Aviões e Músicas* sabe: avião é música para os olhos, e o Lito tem o dom de explicar aviação de um jeito que aproxima todo mundo. O drone **LITO** é uma forma carinhosa de dizer: obrigado por nos ensinar a olhar para cima. 🧡✈️

---

Feito com carinho por **Kaike Guerlinguer**.
