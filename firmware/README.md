# Firmware ESP32 — LITO (BLE)

Recebe pelo **Bluetooth LE** os comandos de voo do app LITO e aciona **4 motores** (ESCs de drone ou motores brushed com MOSFET).

Arquivo: `LITO_ESP32/LITO_ESP32.ino`
Placa: **ESP32 Dev Module** (ESP32 WROOM-32). Compila no Arduino-ESP32 core **3.3.x** (testado 3.3.11).

> ⚠️ **Leia primeiro**
> - Isto é uma **mixagem de empuxo**, não um controlador de voo. Sem PID + IMU o quadricóptero **não se estabiliza** e tomba.
> - O padrão é `MOTOR_TEST_MODE 1`: saída limitada a **30%**. Faça os testes **sem hélices**.
> - Para voar de verdade, use um **flight controller** (Betaflight/INAV) e mande os comandos por RC PWM/MSP em vez de ligar ESCs direto no ESP32 (seção no fim do `.ino`).
> - LiPo + ESC: confira polaridade e GND comum. Curto é risco de incêndio.

---

## Pinagem

| Motor | Posição | GPIO |
| --- | --- | --- |
| FL | frente-esquerda | 25 |
| FR | frente-direita | 26 |
| BL | trás-esquerda | 27 |
| BR | trás-direita | 14 |

- **ESC de drone:** sinal PWM 50 Hz, 1000 µs (parado) → 2000 µs (máximo). GND do ESC junto com o GND do ESP32.
- **Motor brushed:** MOSFET/ponte H, PWM 20 kHz, duty 0–1023.

Para usar brushed, troque no topo do `.ino`:

```cpp
#define MOTOR_TYPE 1
```

Se um motor girar ao contrário, **troque os dois fios** dele (ou inverta a lógica no seu driver), não mexa no código.

---

## Sensores de distância (6 direções)

O firmware lê **6 sensores ultrassônicos HC-SR04**, um em cada direção. Se qualquer
leitura for **menor que 10 cm**, o comando que aproximaria o drone daquela parede é
**zerado** (os outros eixos continuam livres):

| Parede perto | O que é bloqueado |
| --- | --- |
| frente | `pitch > 0` (não vai para frente) |
| trás | `pitch < 0` (não dá ré) |
| esquerda | `roll < 0` (não vai para a esquerda) |
| direita | `roll > 0` (não vai para a direita) |
| cima | `vertical > 0` (não sobe) |
| baixo | `vertical < 0` (não desce) |

Não é um desvio automático: o drone **para** na direção da parede e espera você
comandar outra direção. Há histerese de 3 cm (bloqueia em <10 cm e só libera
acima de 13 cm) para não ficar oscilando no limite.

### Ligação

| Direção | TRIG | ECHO |
| --- | --- | --- |
| frente | GPIO 13 | GPIO 32 |
| trás | GPIO 4 | GPIO 33 |
| esquerda | GPIO 5 | GPIO 19 |
| direita | GPIO 16 | GPIO 21 |
| cima | GPIO 17 | GPIO 22 |
| baixo | GPIO 18 | GPIO 23 |

- **Alimente os 6 sensores em 5 V** (VCC) com GND comum ao ESP32.
- ⚠️ O pino **ECHO do HC-SR04 é 5 V** e o ESP32 **não é tolerante a 5 V**. Use um
  divisor de tensão em cada ECHO (ex.: **1 kΩ em série + 2 kΩ para o GND**,
  resultando em ~3,3 V) ou compre a versão **HC-SR04P / JSN-SR04T (3,3 V)**.
  Ligar 5 V direto no GPIO pode queimar a placa.
- Se você usa **ESP32-WROVER** (com PSRAM), os GPIO 16 e 17 são da PSRAM: troque
  os TRIG desses dois sensores para outro pino livre e ajuste `DIST_TRIG_PINS`.
- Sem sensor ligado naquele pino, a leitura é tratada como "sem eco" e **não
  bloqueia** (comportamento à prova de falha para não travar o voo, mas não é
  detecção de falha do sensor). Confira a saúde de cada um com o comando `D`.

### Teste e calibração

Com o Monitor Serial aberto (115200), digite `D` para imprimir as 6 leituras:

```text
[LITO] distancias: frente=8cm(!) tras=-- esquerda=42cm direita=61cm cima=-- baixo=7cm(!)
```

`(!)` indica parede a menos de 10 cm. `--` significa sem eco (fora de alcance ou
sensor ausente). Cada sensor é lido em sequência (um a cada 40 ms, ciclo ~240 ms)
por interrupção, sem travar o loop de controle.

Para desligar tudo (ex.: testar sem sensores):

```cpp
#define DIST_SENSORS_ENABLED 0
```

O limite também muda no topo do `.ino`: `#define OBSTACLE_CM 10`.

---

## Como gravar

### Arduino IDE
1. Abra `LITO_ESP32/LITO_ESP32.ino`.
2. Placa: **ESP32 Dev Module**; selecione a porta.
3. **Verificar** e **Carregar**.

### arduino-cli

```powershell
arduino-cli compile --fqbn esp32:esp32:esp32 firmware\LITO_ESP32
arduino-cli upload  --fqbn esp32:esp32:esp32 -p COM5 firmware\LITO_ESP32
```

---

## Protocolo

Nome BLE: **`LITO-DRONE`**

| Item | UUID |
| --- | --- |
| Serviço | `6c69746f-0001-4000-8000-00805f9b34fb` |
| RX (o app **escreve**) | `6c69746f-0002-4000-8000-00805f9b34fb` |
| TX (estado, **notify**) | `6c69746f-0003-4000-8000-00805f9b34fb` |

A característica RX aceita texto. Um ou mais comandos por escrita, separados por `\n`.

| Comando | Efeito |
| --- | --- |
| `ARM` | Habilita os motores (exige comandos neutros). O acelerador só destrava no primeiro comando de subida. |
| `DISARM` | Corta os motores imediatamente. |
| `STOP`, `S` ou `H` | Zera roll/pitch/vertical (sticks no centro). |
| `D` | Imprime as 6 distâncias no Monitor Serial (`(!)` = parede a menos de 10 cm). |
| `?` | Reenvia o estado no TX (notificação compacta, veja abaixo). |
| `roll,pitch,vertical` | Controle contínuo, cada valor em **−1.0 … +1.0**. |

**Status no TX (notificação)**

O firmware manda uma linha curta, que cabe no MTU padrão do BLE (20 bytes):

```text
A1F0N=F
```

| Campo | Significado |
| --- | --- |
| `A1` / `A0` | armado / desarmado |
| `F1` / `F0` | em failsafe / normal |
| `N=` | paredes a menos de 10 cm: `F` frente, `B` trás, `L` esquerda, `R` direita, `U` cima, `D` baixo; `-` = nenhuma |

Ex.: `A1F0N=FL` = armado, sem failsafe, parede perto na frente e na esquerda.
O Monitor Serial mostra a versão completa (`ARMED`, `FAILSAFE`, `BASE`, motores, `NEAR`).

Significado dos eixos (igual à saída do app):

| Valor | Efeito |
| --- | --- |
| `roll > 0` | direita · `roll < 0` esquerda |
| `pitch > 0` | frente · `pitch < 0` trás |
| `vertical > 0` | sobe (acelerador) · `0` = pairar (~50%) · `< 0` desce |

Exemplos:

```text
ARM
0.00,0.00,0.00      → paira
0.35,0.00,0.20      → direita + subindo
0.00,-0.40,0.10     → ré
0.00,0.00,1.00      → sobe no máximo permitido
DISARM
```

**Failsafe**

| Tempo sem pacote válido | Ação |
| --- | --- |
| 400 ms | corta os motores (failsafe) |
| 1500 ms | desarma sozinho |
| desconectou o BLE | desarma na hora |

O app precisa enviar o pacote continuamente (20–50 Hz). Ao reconectar, é preciso mandar `ARM` de novo.

---

## Teste sem app (Monitor Serial)

Abra o Monitor Serial em **115200**, sem linha no fim (`\n`):

```text
ARM
0,0,0.30
0,0,0.30        ← reenvie a cada ~1 s para não cair no failsafe
DISARM
```

O LED da placa (GPIO 2) indica o estado:

| LED | Estado |
| --- | --- |
| piscando lento (1,8 s) | aguardando conexão BLE |
| piscando médio (0,8 s) | BLE conectado, desarmado |
| piscando rápido (0,1 s) | armado |

---

## Teste rápido pelo navegador (Web Bluetooth)

No **Chrome/Edge**, abra a página do LITO (ou qualquer página), clique nela uma vez e cole no console (F12):

```js
const SERVICE = '6c69746f-0001-4000-8000-00805f9b34fb';
const RX      = '6c69746f-0002-4000-8000-00805f9b34fb';

const device = await navigator.bluetooth.requestDevice({
  filters: [{ name: 'LITO-DRONE' }],
  optionalServices: [SERVICE]
});
const server = await device.gatt.connect();
const service = await server.getPrimaryService(SERVICE);
const rx = await service.getCharacteristic(RX);

const enc = new TextEncoder();
const send = (text) => rx.writeValueWithoutResponse(enc.encode(text));

await send('ARM');
const timer = setInterval(() => send('0,0,0.30'), 50);  // sobe devagar (linha viva)

// para parar:
// clearInterval(timer); await send('DISARM');
```

> `requestDevice` exige um gesto do usuário. Se o console reclamar, coloque o trecho dentro do `onclick` de um botão na página.

O app já tem esse botão: **“Conectar ao drone real”**, com status e **Armar/Desarmar motores**. O firmware abaixo é o que roda no ESP32; o trecho de console serve para testes isolados.

---

## Para voo real (recomendado)

Se o drone já tem flight controller, **não** ligue os ESCs no ESP32. Use o ESP32 como receptor e gere 4 canais de RC PWM (50 Hz, 1000–2000 µs) para o controlador:

| Canal | GPIO sugerido | Valor |
| --- | --- | --- |
| ROLL | 25 | `1500 + roll * 400` |
| PITCH | 26 | `1500 + pitch * 400` |
| THR | 27 | `1000 + ((vertical + 1) / 2) * 1000` |
| YAW | 14 | `1500` (o app ainda não tem yaw) |

Assim o flight controller cuida da estabilização e o LITO vira um controle por gestos. O `.ino` traz essa observação no fim do arquivo.
