/*
 * ============================================================================
 *  LITO — firmware ESP32 (Bluetooth LE) para controle dos motores
 *  Homenagem a Lito Sousa — Aviões e Músicas
 * ============================================================================
 *
 *  Recebe pela BLE um pacote de controle com a mesma saída do app LITO:
 *
 *      "<roll>,<pitch>,<vertical>\n"       em -1.0 .. +1.0
 *
 *        roll     > 0  → direita        (lateral)
 *        pitch    > 0  → frente
 *        vertical > 0  → sobe           (acelerador)
 *
 *  Comandos extras (texto, sem números):
 *      ARM          arma os motores (necessário para girar)
 *      DISARM       corta os motores
 *      STOP / S     zera os comandos (sticks no centro)
 *      ?            devolve o estado no canal de notificação (TX)
 *      D            imprime as 6 distâncias no Monitor Serial
 *
 *  Exemplos:
 *      "0.00,0.00,0.00"   paira / neutral
 *      "0.35,0.00,0.20"   para a direita e subindo
 *      "0.00,-0.40,0.10"  ré
 *      "ARM" ... "0,0,0.5"
 *
 *  ---------------------------------------------------------------------------
 *  ⚠️  LEIA ANTES DE LIGAR OS MOTORES
 *  ---------------------------------------------------------------------------
 *  1. Este sketch é uma MIXAGEM DE EMPUXO (thrust mixer), NÃO um controlador
 *     de voo. Um quadricóptero real precisa de PID + IMU (giroscópio) para se
 *     estabilizar. Sem isso, ele tomba. Use este firmware para:
 *        • testes de bancada com as hélices REMOVIDAS;
 *        • um carrinho/robô com 4 rodas (motores brushed);
 *        • acionar ESCs de um drone que já tem flight controller (veja abaixo).
 *  2. MOTOR_TEST_MODE = 1 limita a saída a 30% e é o padrão.
 *     Só mude para 0 depois dos testes, com o modelo preso e longe de pessoas.
 *  3. Mesmo armado, os motores só começam a girar quando chega um comando de
 *     subida (vertical > 0.05). Sem pacotes por 0,4 s os motores são cortados
 *     e, em 1,5 s, o sistema desarma sozinho.
 *  4. Se o drone já tem flight controller (Betaflight/INAV), NÃO ligue os ESCs
 *     direto no ESP32: use o ESP32 para gerar 4 canais PWM de RC (ou MSP).
 *     Este sketch pode ser adaptado para isso (veja "SAÍDA PARA FLIGHT
 *     CONTROLLER" no fim do arquivo).
 *  4. Bateria LiPo + ESCs: respeite polaridade, calibre os ESCs e use um *     "power module"/BEC adequado. Um curto pode causar incêndio.
 *
 *  ---------------------------------------------------------------------------
 *  Hardware sugerido (ESP32 DevKit v1 / WROOM-32)
 *  ---------------------------------------------------------------------------
 *      Motor FL  -> GPIO 25
 *      Motor FR  -> GPIO 26
 *      Motor BL  -> GPIO 27
 *      Motor BR  -> GPIO 14
 *      GND do ESP32 junto com o GND dos ESCs / MOSFETs (GND comum!)
 *
 *  Sensores de distância (6 direções, HC-SR04) — uma parede a menos de 10 cm
 *  bloqueia o movimento naquela direção:
 *      frente   TRIG 13 / ECHO 32
 *      trás     TRIG  4 / ECHO 33
 *      esquerda TRIG  5 / ECHO 19
 *      direita  TRIG 16 / ECHO 21
 *      cima     TRIG 17 / ECHO 22
 *      baixo    TRIG 18 / ECHO 23
 *  (o ECHO do HC-SR04 é 5 V: use divisor 1k+2k ou sensor 3,3 V)
 *
 *  ESCs: sinal PWM 50 Hz, 1000 µs (parado) a 2000 µs (máximo).
 *  Motores brushed: MOSFET/ponte H, PWM 20 kHz, duty 0..1023.
 *
 *  ---------------------------------------------------------------------------
 *  Bibliotecas
 *  ---------------------------------------------------------------------------
 *  Nenhuma instalação extra: usa o core "esp32 by Espressif" (BLE nativo).
 *  Placa: "ESP32 Dev Module". Arduino IDE 2.x ou arduino-cli.
 *
 *  Para testar sem o app: abra o Monitor Serial (115200) e digite os mesmos
 *  comandos ("ARM", "0,0,0.4", "DISARM").
 * ============================================================================
 */

#include <Arduino.h>
#include <strings.h>
#include <driver/gpio.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

/* ==========================================================================
 *  1) CONFIGURAÇÃO
 * ========================================================================== */

// 0 = ESCs de drone (1000–2000 µs) | 1 = motores brushed (MOSFET/ponte H)
#define MOTOR_TYPE              0

// 1 = modo bancada: limita o acelerador a 30% (MANTENHA 1 NOS TESTES)
#define MOTOR_TEST_MODE         1

// Limite absoluto do acelerador (0.0–1.0). Em teste, 0.30.
#define THROTTLE_LIMIT          (MOTOR_TEST_MODE ? 0.30f : 1.00f)

// Ponto de "pairar" usado para converter vertical (-1..1) em acelerador:
// vertical 0 → HOVER_THROTTLE | vertical +1 → 1.0 | vertical -1 → 0.0
#define HOVER_THROTTLE          0.50f

// Quanto roll/pitch deslocam os motores (0.0–0.5). 0.25 = mixagem suave.
#define MIX_GAIN                0.25f

// Suavização/slew: quanto o comando e os motores podem mudar por segundo.
#define COMMAND_SLEW_PER_S      6.0f
#define MOTOR_SLEW_PER_S        4.0f

// Failsafe: sem pacotes válidos, corta os motores e depois desarma.
#define LINK_TIMEOUT_MS         400
#define LINK_DISARM_MS          1500

// LEDs / status
#define STATUS_LED_PIN          2
#define STATUS_NOTIFY_MS        1000

// Pinos dos motores: 0=FL, 1=FR, 2=BL, 3=BR
// (confira a ordem física no seu quadro; troque aqui se necessário)
static const uint8_t MOTOR_PINS[4] = { 25, 26, 27, 14 };

// ESCs
static const uint16_t ESC_MIN_US   = 1000;
static const uint16_t ESC_MAX_US   = 2000;
static const uint32_t ESC_FREQ_HZ  = 50;
static const uint8_t  ESC_RES_BITS = 16;

// Brushed
static const uint32_t BRUSHED_FREQ_HZ  = 20000;
static const uint8_t  BRUSHED_RES_BITS = 10;

// BLE
static const char* BLE_NAME         = "LITO-DRONE";
static const char* SERVICE_UUID     = "6c69746f-0001-4000-8000-00805f9b34fb";
static const char* RX_CHAR_UUID     = "6c69746f-0002-4000-8000-00805f9b34fb";
static const char* TX_CHAR_UUID     = "6c69746f-0003-4000-8000-00805f9b34fb";

/* --------------------------------------------------------------------------
 *  SENSORES DE DISTÂNCIA (6 direções, HC-SR04)
 * --------------------------------------------------------------------------
 *  Se qualquer sensor medir menos de OBSTACLE_CM, o firmware zera o comando
 *  que aproximaria o drone daquela parede (os outros eixos continuam livres).
 *  Ex.: parede na frente → não vai para frente; parede embaixo → não desce.
 *
 *  Leitura sem bloquear o loop: um sensor é disparado a cada DIST_TRIGGER_MS
 *  e o eco é medido por interrupção (precisão de microssegundos).
 *
 *  Um sensor ausente/desligado é tratado como "sem leitura" (não bloqueia).
 *  Use o comando 'D' no Monitor Serial (ou no app) para conferir as leituras.
 * -------------------------------------------------------------------------- */
#define DIST_SENSORS_ENABLED    1
#define OBSTACLE_CM             10      // parede a menos de 10 cm
#define OBSTACLE_HYST_CM        3       // histerese para não oscilar no limite
#define DIST_TRIGGER_MS         40      // um sensor a cada 40 ms (ciclo ~240 ms)
#define DIST_MIN_US             100     // ~1,7 cm
#define DIST_MAX_US             12000   // ~207 cm (acima disso = sem leitura)

/* ==========================================================================
 *  2) ESTADO
 * ========================================================================== */

static bool     bleConnected = false;
static bool     armed        = false;
static bool     failsafe     = false;

static float    targetRoll   = 0.0f;   // -1..1
static float    targetPitch  = 0.0f;   // -1..1
static float    targetVert   = 0.0f;   // -1..1

static float    smoothRoll   = 0.0f;
static float    smoothPitch  = 0.0f;
static float    smoothVert   = 0.0f;

static float    motorLevel[4] = { 0.0f, 0.0f, 0.0f, 0.0f };
static float    motorTarget[4] = { 0.0f, 0.0f, 0.0f, 0.0f };

// Depois de armar, os motores só giram quando chega um comando de subida
// (vertical > 0.05). Evita o drone "pular" a 50% só por estar armado.
static bool     throttleUnlocked = false;

static uint32_t lastPacketMs = 0;
static uint32_t lastLoopMs   = 0;
static uint32_t lastNotifyMs = 0;
static uint32_t lastLedMs    = 0;
static bool     ledState     = false;

static BLEServer*         bleServer  = nullptr;
static BLECharacteristic* txChar     = nullptr;

static void motorWrite(uint8_t index, float level);

/* ==========================================================================
 *  2b) SENSORES DE DISTÂNCIA (6 direções)
 * ========================================================================== */

enum {
  DIR_FRONT = 0,
  DIR_BACK,
  DIR_LEFT,
  DIR_RIGHT,
  DIR_UP,
  DIR_DOWN,
  DIR_COUNT
};

static const char  DIST_CODES[DIR_COUNT] = { 'F', 'B', 'L', 'R', 'U', 'D' };
static const char* DIST_NAMES[DIR_COUNT] = { "frente", "tras", "esquerda", "direita", "cima", "baixo" };
static bool        obstacleNear[DIR_COUNT] = { false, false, false, false, false, false };

#if DIST_SENSORS_ENABLED

static const uint8_t DIST_TRIG_PINS[DIR_COUNT] = { 13, 4, 5, 16, 17, 18 };
static const uint8_t DIST_ECHO_PINS[DIR_COUNT] = { 32, 33, 19, 21, 22, 23 };

static volatile uint32_t echoRiseUs[DIR_COUNT];
static volatile uint32_t echoPulseUs[DIR_COUNT];
static volatile bool     echoDone[DIR_COUNT];

static uint16_t distCm[DIR_COUNT];
static bool     distValid[DIR_COUNT];
static uint8_t  distIndex = DIR_COUNT - 1;
static uint32_t lastDistTriggerMs = 0;

// Interrupção de cada sensor: mede a largura do pulso no ECHO
#define LITO_ECHO_ISR(idx)                                                   \
  static void IRAM_ATTR litoEcho##idx() {                                    \
    if (gpio_get_level((gpio_num_t)DIST_ECHO_PINS[idx]) != 0) {              \
      echoRiseUs[idx] = micros();                                            \
    } else {                                                                 \
      echoPulseUs[idx] = micros() - echoRiseUs[idx];                         \
      echoDone[idx] = true;                                                  \
    }                                                                        \
  }

LITO_ECHO_ISR(0)
LITO_ECHO_ISR(1)
LITO_ECHO_ISR(2)
LITO_ECHO_ISR(3)
LITO_ECHO_ISR(4)
LITO_ECHO_ISR(5)

static void (*const ECHO_ISRS[DIR_COUNT])() = {
  litoEcho0, litoEcho1, litoEcho2, litoEcho3, litoEcho4, litoEcho5
};

static void sensorsInit() {
  for (uint8_t i = 0; i < DIR_COUNT; i++) {
    pinMode(DIST_TRIG_PINS[i], OUTPUT);
    digitalWrite(DIST_TRIG_PINS[i], LOW);
    pinMode(DIST_ECHO_PINS[i], INPUT_PULLDOWN);
    attachInterrupt(digitalPinToInterrupt(DIST_ECHO_PINS[i]), ECHO_ISRS[i], CHANGE);
    distCm[i] = 0;
    distValid[i] = false;
    obstacleNear[i] = false;
  }
}

static void distTrigger(uint8_t dir) {
  const uint8_t pin = DIST_TRIG_PINS[dir];
  digitalWrite(pin, LOW);
  delayMicroseconds(2);
  digitalWrite(pin, HIGH);
  delayMicroseconds(10);
  digitalWrite(pin, LOW);
}

/** Dispara um sensor por vez e finaliza a leitura anterior (sem bloquear). */
static void updateDistanceSensors(uint32_t now) {
  if (now - lastDistTriggerMs < DIST_TRIGGER_MS) return;
  lastDistTriggerMs = now;

  const uint8_t prev = distIndex;

  if (echoDone[prev]) {
    const uint32_t pulse = echoPulseUs[prev];
    if (pulse >= DIST_MIN_US && pulse <= DIST_MAX_US) {
      // 58 µs por cm (ida e volta); +29 para arredondar
      distCm[prev] = (uint16_t)((pulse + 29) / 58);
      distValid[prev] = true;
    } else {
      distValid[prev] = false;
    }
    echoDone[prev] = false;
  } else {
    distValid[prev] = false;   // sem eco: fora de alcance ou sensor ausente
  }

  distIndex = (uint8_t)((prev + 1) % DIR_COUNT);
  distTrigger(distIndex);
}

#else

static void sensorsInit() {}
static void updateDistanceSensors(uint32_t now) { (void)now; }

#endif  // DIST_SENSORS_ENABLED

/** Atualiza "parede perto" com histerese para não oscilar no limite. */
static void evaluateObstacles() {
  for (uint8_t i = 0; i < DIR_COUNT; i++) {
#if DIST_SENSORS_ENABLED
    if (!distValid[i]) {
      obstacleNear[i] = false;
      continue;
    }
    if (distCm[i] < OBSTACLE_CM) {
      obstacleNear[i] = true;
    } else if (distCm[i] > OBSTACLE_CM + OBSTACLE_HYST_CM) {
      obstacleNear[i] = false;
    }
    // entre 10 e 13 cm mantém o estado anterior (histerese)
#else
    obstacleNear[i] = false;
#endif
  }
}

/** Zera o comando que levaria o drone contra uma parede a menos de 10 cm. */
static void applyObstacleLimits() {
  if (obstacleNear[DIR_FRONT] && targetPitch > 0.0f) targetPitch = 0.0f;
  if (obstacleNear[DIR_BACK]  && targetPitch < 0.0f) targetPitch = 0.0f;
  if (obstacleNear[DIR_LEFT]  && targetRoll  < 0.0f) targetRoll  = 0.0f;
  if (obstacleNear[DIR_RIGHT] && targetRoll  > 0.0f) targetRoll  = 0.0f;
  if (obstacleNear[DIR_UP]    && targetVert  > 0.0f) targetVert  = 0.0f;
  if (obstacleNear[DIR_DOWN]  && targetVert  < 0.0f) targetVert  = 0.0f;
}

/** Códigos compactos para o BLE (ex.: "FL" ou "-"). */
static void buildNearCodes(char* out, size_t size) {
  size_t pos = 0;
  for (uint8_t i = 0; i < DIR_COUNT && pos + 1 < size; i++) {
    if (obstacleNear[i]) out[pos++] = DIST_CODES[i];
  }
  if (pos == 0) out[pos++] = '-';
  out[pos] = '\0';
}

static void printDistances() {
  Serial.print("[LITO] distancias:");
  for (uint8_t i = 0; i < DIR_COUNT; i++) {
    Serial.printf(" %s=", DIST_NAMES[i]);
#if DIST_SENSORS_ENABLED
    if (distValid[i]) Serial.printf("%ucm%s", distCm[i], obstacleNear[i] ? "(!)" : "");
    else Serial.print("--");
#else
    Serial.print("off");
#endif
  }
  Serial.println();
}

/* ==========================================================================
 *  3) SAÍDA PWM (LEDC)
 * ========================================================================== */

#if defined(ESP_ARDUINO_VERSION_MAJOR) && (ESP_ARDUINO_VERSION_MAJOR >= 3)
  #define LITO_LEDC_V3 1
#else
  #define LITO_LEDC_V3 0
#endif

static inline float clampf(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static uint32_t escUsToDuty(uint16_t us) {
  const uint32_t periodUs = 1000000UL / ESC_FREQ_HZ;         // 20000
  const uint32_t maxDuty  = (1UL << ESC_RES_BITS) - 1UL;     // 65535
  return (uint32_t)(((uint64_t)us * maxDuty) / periodUs);
}

static void outputsInit() {
  for (uint8_t i = 0; i < 4; i++) {
#if MOTOR_TYPE == 0
    const uint32_t freq = ESC_FREQ_HZ;
    const uint8_t  bits = ESC_RES_BITS;
#else
    const uint32_t freq = BRUSHED_FREQ_HZ;
    const uint8_t  bits = BRUSHED_RES_BITS;
#endif
#if LITO_LEDC_V3
    ledcAttach(MOTOR_PINS[i], freq, bits);
#else
    ledcSetup(i, freq, bits);
    ledcAttachPin(MOTOR_PINS[i], i);
#endif
  }
  // começa tudo parado
  for (uint8_t i = 0; i < 4; i++) {
    motorLevel[i] = 0.0f;
    motorTarget[i] = 0.0f;
    motorWrite(i, 0.0f);
  }
}

static void motorWrite(uint8_t index, float level) {
  level = clampf(level, 0.0f, 1.0f);
  uint32_t duty;

#if MOTOR_TYPE == 0
  const uint16_t us = (uint16_t)lroundf(ESC_MIN_US + level * (float)(ESC_MAX_US - ESC_MIN_US));
  duty = escUsToDuty(us);
#else
  const uint32_t maxDuty = (1UL << BRUSHED_RES_BITS) - 1UL;
  duty = (uint32_t)lroundf(level * (float)maxDuty);
#endif

#if LITO_LEDC_V3
  ledcWrite(MOTOR_PINS[index], duty);
#else
  ledcWrite(index, duty);
#endif
}

/* ==========================================================================
 *  4) MOTORES / MIXAGEM
 * ========================================================================== */

static void cutMotors() {
  throttleUnlocked = false;
  for (uint8_t i = 0; i < 4; i++) {
    motorTarget[i] = 0.0f;
    motorLevel[i]  = 0.0f;
    motorWrite(i, 0.0f);
  }
}

static void updateMix() {
  // Desarmado ou em failsafe: motores realmente em zero, sem mixagem
  if (!armed || failsafe) {
    cutMotors();
    return;
  }

  // Comandos suavizados
  const float roll  = smoothRoll;
  const float pitch = smoothPitch;
  const float vert  = smoothVert;

  float base = 0.0f;
  // destrava o acelerador no primeiro comando de subida
  if (!throttleUnlocked && targetVert > 0.05f) {
    throttleUnlocked = true;
    Serial.println("[LITO] acelerador destravado");
  }
  if (throttleUnlocked) {
    // vertical -1..1 → acelerador 0..1, com "pairar" em HOVER_THROTTLE
    base = clampf(HOVER_THROTTLE + vert * HOVER_THROTTLE, 0.0f, 1.0f);
  }

  // Mixagem X: pitch>0 = frente (traseiros mais fortes), roll>0 = direita
  float m[4];
  m[0] = base - pitch * MIX_GAIN + roll * MIX_GAIN;  // FL
  m[1] = base - pitch * MIX_GAIN - roll * MIX_GAIN;  // FR
  m[2] = base + pitch * MIX_GAIN + roll * MIX_GAIN;  // BL
  m[3] = base + pitch * MIX_GAIN - roll * MIX_GAIN;  // BR

  for (uint8_t i = 0; i < 4; i++) {
    m[i] = clampf(m[i], 0.0f, 1.0f);
  }

  // A saturação pode tirar a diferença entre motores: reescala para manter
  // a atitude relativa (evita "perder" o roll/pitch perto do máximo).
  float peak = 0.0f;
  for (uint8_t i = 0; i < 4; i++) if (m[i] > peak) peak = m[i];
  if (peak > 1.0f && peak > 0.0f) {
    const float scale = 1.0f / peak;
    for (uint8_t i = 0; i < 4; i++) m[i] *= scale;
  }

  // Limite de segurança do modo bancada (escala tudo, mantém a mixagem)
  for (uint8_t i = 0; i < 4; i++) {
    motorTarget[i] = m[i] * THROTTLE_LIMIT;
  }
}

static void updateMotorSlew(float dt) {
  const float maxStep = MOTOR_SLEW_PER_S * dt;
  for (uint8_t i = 0; i < 4; i++) {
    float diff = motorTarget[i] - motorLevel[i];
    if (diff > maxStep) diff = maxStep;
    if (diff < -maxStep) diff = -maxStep;
    motorLevel[i] = clampf(motorLevel[i] + diff, 0.0f, 1.0f);
    motorWrite(i, motorLevel[i]);
  }
}

static void updateCommands(float dt) {
  // Obstáculos são avaliados antes de suavizar: se uma parede está a menos
  // de 10 cm, o comando naquela direção é zerado e a suavização freia o drone.
  evaluateObstacles();
  applyObstacleLimits();

  const float k = 1.0f - expf(-COMMAND_SLEW_PER_S * dt);
  smoothRoll  += (targetRoll  - smoothRoll)  * k;
  smoothPitch += (targetPitch - smoothPitch) * k;
  smoothVert  += (targetVert  - smoothVert)  * k;
}

/* ==========================================================================
 *  5) SEGURANÇA
 * ========================================================================== */

static void disarm(const char* reason) {
  if (armed) {
    Serial.printf("[LITO] DISARM (%s)\n", reason ? reason : "");
  }
  armed = false;
  failsafe = false;
  targetRoll = targetPitch = targetVert = 0.0f;
  smoothRoll = smoothPitch = smoothVert = 0.0f;
  cutMotors();
}

static bool arm() {
  if (armed) return true;

  // Só arma com os comandos neutros (evita partir com o acelerador alto)
  if (fabsf(targetVert) > 0.15f || fabsf(targetRoll) > 0.15f || fabsf(targetPitch) > 0.15f) {
    Serial.println("[LITO] ARM RECUSADO: comandos fora do neutro");
    return false;
  }

  armed = true;
  failsafe = false;
  lastPacketMs = millis();
  lastLoopMs = millis();
  smoothRoll = smoothPitch = smoothVert = 0.0f;
  cutMotors();
  Serial.println("[LITO] ARMADO — motores habilitados");
  return true;
}

/* ==========================================================================
 *  6) PROTOCOLO
 * ========================================================================== */

static void sendStatus() {
  if (!txChar) return;

  char nearCodes[DIR_COUNT + 1];
  buildNearCodes(nearCodes, sizeof(nearCodes));

  // Notificação compacta (cabe no MTU padrão de 20 bytes):
  //   A<armado>F<failsafe>N=<códigos>
  // Ex.: "A1F0N=F" (parede na frente), "A0F0N=-" (nada perto)
  char compact[24];
  snprintf(compact, sizeof(compact), "A%dF%dN=%s",
           armed ? 1 : 0,
           failsafe ? 1 : 0,
           nearCodes);

  txChar->setValue((uint8_t*)compact, strlen(compact));
  if (bleConnected) {
    txChar->notify();
  }

  // Log completo no Serial (mais legível para depuração)
  Serial.printf("[LITO] ARMED=%d FAILSAFE=%d BLE=%d BASE=%.2f M=%.2f,%.2f,%.2f,%.2f NEAR=%s\n",
                armed ? 1 : 0,
                failsafe ? 1 : 0,
                bleConnected ? 1 : 0,
                armed ? clampf(HOVER_THROTTLE + smoothVert * HOVER_THROTTLE, 0.0f, 1.0f) * THROTTLE_LIMIT : 0.0f,
                motorLevel[0], motorLevel[1], motorLevel[2], motorLevel[3],
                nearCodes);
}

static void parseCommand(char* buf) {
  // remove espaços das pontas
  while (*buf == ' ' || *buf == '\t') buf++;
  size_t len = strlen(buf);
  while (len > 0 && (buf[len - 1] == '\r' || buf[len - 1] == '\n' || buf[len - 1] == ' ')) {
    buf[--len] = '\0';
  }
  if (len == 0) return;

  if (strcasecmp(buf, "ARM") == 0) {
    arm();
    return;
  }
  if (strcasecmp(buf, "DISARM") == 0) {
    disarm("comando");
    return;
  }
  if (strcasecmp(buf, "STOP") == 0 || strcasecmp(buf, "S") == 0 || strcasecmp(buf, "H") == 0) {
    targetRoll = targetPitch = targetVert = 0.0f;
    lastPacketMs = millis();
    return;
  }
  if (strcmp(buf, "?") == 0) {
    sendStatus();
    return;
  }
  if (strcasecmp(buf, "D") == 0) {
    printDistances();
    return;
  }

  // "roll,pitch,vertical"
  float r = 0, p = 0, v = 0;
  if (sscanf(buf, "%f,%f,%f", &r, &p, &v) == 3) {
    targetRoll  = clampf(r, -1.0f, 1.0f);
    targetPitch = clampf(p, -1.0f, 1.0f);
    targetVert  = clampf(v, -1.0f, 1.0f);
    lastPacketMs = millis();
    return;
  }

  Serial.printf("[LITO] pacote ignorado: '%s'\n", buf);
}

/* ==========================================================================
 *  7) BLE
 * ========================================================================== */

class LitoServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    bleConnected = true;
    // Segurança: sempre desarma ao conectar
    disarm("conectou");
    Serial.println("[LITO] BLE conectado");
  }

  void onDisconnect(BLEServer* server) override {
    bleConnected = false;
    disarm("BLE desconectou");
    Serial.println("[LITO] BLE desconectado");
    // volta a anunciar
    server->startAdvertising();
  }
};

class LitoRxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* characteristic) override {
    const uint8_t* data = characteristic->getData();
    size_t n = characteristic->getLength();
    if (data == nullptr || n == 0) return;

    char buf[64];
    if (n > sizeof(buf) - 1) n = sizeof(buf) - 1;
    memcpy(buf, data, n);
    buf[n] = '\0';

    // pode vir mais de um comando separado por '\n'
    char* line = strtok(buf, "\n");
    while (line != nullptr) {
      parseCommand(line);
      line = strtok(nullptr, "\n");
    }
  }
};

static void bleInit() {
  BLEDevice::init(BLE_NAME);
  BLEDevice::setPower(ESP_PWR_LVL_P7);

  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new LitoServerCallbacks());

  BLEService* service = bleServer->createService(SERVICE_UUID);

  BLECharacteristic* rx = service->createCharacteristic(
    RX_CHAR_UUID,
    BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  rx->setCallbacks(new LitoRxCallbacks());

  txChar = service->createCharacteristic(
    TX_CHAR_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  txChar->addDescriptor(new BLE2902());

  service->start();

  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->setMinPreferred(0x06);
  advertising->setMinPreferred(0x12);
  BLEDevice::startAdvertising();

  Serial.printf("[LITO] BLE '%s' anunciando\n", BLE_NAME);
}

/* ==========================================================================
 *  8) SERIAL (para testar sem Bluetooth)
 * ========================================================================== */

static char serialBuf[64];
static size_t serialLen = 0;

static void handleSerial() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (serialLen > 0) {
        serialBuf[serialLen] = '\0';
        parseCommand(serialBuf);
        serialLen = 0;
      }
    } else if (serialLen < sizeof(serialBuf) - 1) {
      serialBuf[serialLen++] = c;
    }
  }
}

/* ==========================================================================
 *  9) STATUS / LOOP
 * ========================================================================== */

static void updateLinkSafety(uint32_t now) {
  const uint32_t silent = now - lastPacketMs;

  if (armed && silent > LINK_TIMEOUT_MS && !failsafe) {
    failsafe = true;
    targetRoll = targetPitch = targetVert = 0.0f;
    smoothRoll = smoothPitch = smoothVert = 0.0f;
    cutMotors();
    Serial.println("[LITO] FAILSAFE: sem pacotes, motores cortados");
  }

  if (armed && silent > LINK_DISARM_MS) {
    disarm("failsafe");
  }

  if (failsafe && silent <= LINK_TIMEOUT_MS) {
    failsafe = false;
  }
}

static void updateLed(uint32_t now) {
  uint32_t period;

  if (armed) {
    period = 100;                      // rápido = armado
  } else if (bleConnected) {
    period = 800;                      // conectado
  } else {
    period = 1800;                     // aguardando conexão
  }

  if (now - lastLedMs >= period) {
    lastLedMs = now;
    ledState = !ledState;
    digitalWrite(STATUS_LED_PIN, ledState ? HIGH : LOW);
  }
}

void setup() {
  Serial.begin(115200);
  delay(150);
  Serial.println();
  Serial.println("==============================================");
  Serial.println(" LITO — ESP32 BLE motor controller");
  Serial.println(" cmd: ARM | roll,pitch,vertical | D | DISARM");
  Serial.println("==============================================");

  pinMode(STATUS_LED_PIN, OUTPUT);
  digitalWrite(STATUS_LED_PIN, LOW);

  outputsInit();
  sensorsInit();

  bleInit();

  lastPacketMs = millis();
  lastLoopMs = millis();

  Serial.printf("[LITO] tipo=%s limite=%.0f%% pino motores=%u,%u,%u,%u\n",
                MOTOR_TYPE == 0 ? "ESC" : "BRUSHED",
                THROTTLE_LIMIT * 100.0f,
                MOTOR_PINS[0], MOTOR_PINS[1], MOTOR_PINS[2], MOTOR_PINS[3]);

  if (MOTOR_TEST_MODE) {
    Serial.println("[LITO] MOTOR_TEST_MODE=1: acelerador limitado a 30%");
  }

  Serial.printf("[LITO] sensores de distancia: %s (parede < %d cm)\n",
                DIST_SENSORS_ENABLED ? "ligados" : "desligados",
                OBSTACLE_CM);
}

void loop() {
  const uint32_t now = millis();

  handleSerial();
  updateDistanceSensors(now);      // um sensor por vez, sem bloquear

  if (now - lastLoopMs >= 10) {           // ~100 Hz
    const float dt = (now - lastLoopMs) / 1000.0f;
    lastLoopMs = now;

    updateLinkSafety(now);
    updateCommands(dt);
    updateMix();
    updateMotorSlew(dt);
  }

  updateLed(now);

  if (now - lastNotifyMs >= STATUS_NOTIFY_MS) {
    lastNotifyMs = now;
    sendStatus();
  }
}

/* ==========================================================================
 *  SAÍDA PARA FLIGHT CONTROLLER (opcional)
 * --------------------------------------------------------------------------
 *  Se o seu drone já tem um flight controller, NÃO alimente os ESCs pelo
 *  ESP32. Em vez disso, gere 4 canais de RC (PWM 50 Hz, 1000–2000 µs):
 *
 *      ROLL  -> GPIO 25
 *      PITCH -> GPIO 26
 *      THR   -> GPIO 27
 *      YAW   -> GPIO 14
 *
 *  No controlador, configure o modo "PWM receiver". Faça o mapeamento:
 *
 *      roll  = 1500 + targetRoll  * 400
 *      pitch = 1500 + targetPitch * 400
 *      thr   = 1000 + ((targetVert + 1) * 0.5) * 1000
 *      yaw   = 1500   (sem comando de yaw no app atual)
 *
 *  Assim o flight controller cuida da estabilização (PID/IMU) e o app LITO
 *  vira um "controle remoto" por gestos. Essa é a forma segura de voar.
 * ========================================================================== */
