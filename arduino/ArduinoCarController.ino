#include <Servo.h>
#include <SoftwareSerial.h>

// HC-05/HC-06 TX -> Uno D2, Uno D3 -> HC-05/HC-06 RX (through a divider).
SoftwareSerial bluetooth(2, 3);
Servo steering;

const uint8_t MOTOR_LEFT_ENABLE = 5;
const uint8_t MOTOR_RIGHT_ENABLE = 6;
const uint8_t MOTOR_LEFT_IN1 = 7;
const uint8_t MOTOR_LEFT_IN2 = 8;
const uint8_t MOTOR_RIGHT_IN1 = 10;
const uint8_t MOTOR_RIGHT_IN2 = 11;
const uint8_t STEERING_SERVO_PIN = 9;
const uint8_t BUZZER_PIN = 4;
const uint8_t LIGHT_PIN = 12;

const uint8_t MOTOR_SPEED = 180;
const uint8_t STEERING_CENTER = 90;
const uint8_t STEERING_LEFT = 55;
const uint8_t STEERING_RIGHT = 125;
const unsigned long DRIVE_TIMEOUT_MS = 1000;

bool lightsOn = false;
bool motorsMoving = false;
bool buzzerOn = false;
unsigned long lastDriveCommandAt = 0;
unsigned long lastBuzzerCommandAt = 0;

void stopMotors() {
  analogWrite(MOTOR_LEFT_ENABLE, 0);
  analogWrite(MOTOR_RIGHT_ENABLE, 0);
  digitalWrite(MOTOR_LEFT_IN1, LOW);
  digitalWrite(MOTOR_LEFT_IN2, LOW);
  digitalWrite(MOTOR_RIGHT_IN1, LOW);
  digitalWrite(MOTOR_RIGHT_IN2, LOW);
  motorsMoving = false;
}

void driveForward() {
  digitalWrite(MOTOR_LEFT_IN1, HIGH);
  digitalWrite(MOTOR_LEFT_IN2, LOW);
  digitalWrite(MOTOR_RIGHT_IN1, HIGH);
  digitalWrite(MOTOR_RIGHT_IN2, LOW);
  analogWrite(MOTOR_LEFT_ENABLE, MOTOR_SPEED);
  analogWrite(MOTOR_RIGHT_ENABLE, MOTOR_SPEED);
  motorsMoving = true;
  lastDriveCommandAt = millis();
}

void driveBackward() {
  digitalWrite(MOTOR_LEFT_IN1, LOW);
  digitalWrite(MOTOR_LEFT_IN2, HIGH);
  digitalWrite(MOTOR_RIGHT_IN1, LOW);
  digitalWrite(MOTOR_RIGHT_IN2, HIGH);
  analogWrite(MOTOR_LEFT_ENABLE, MOTOR_SPEED);
  analogWrite(MOTOR_RIGHT_ENABLE, MOTOR_SPEED);
  motorsMoving = true;
  lastDriveCommandAt = millis();
}

void handleCommand(char command) {
  switch (command) {
    case 'F':
      driveForward();
      break;
    case 'B':
      driveBackward();
      break;
    case 'S':
      stopMotors();
      break;
    case 'L':
      steering.write(STEERING_LEFT);
      break;
    case 'R':
      steering.write(STEERING_RIGHT);
      break;
    case 'C':
      steering.write(STEERING_CENTER);
      break;
    case 'T':
      lightsOn = !lightsOn;
      digitalWrite(LIGHT_PIN, lightsOn ? HIGH : LOW);
      break;
    case 'H':
      digitalWrite(BUZZER_PIN, HIGH);
      buzzerOn = true;
      lastBuzzerCommandAt = millis();
      break;
    case 'h':
      digitalWrite(BUZZER_PIN, LOW);
      buzzerOn = false;
      break;
  }
}

void setup() {
  pinMode(MOTOR_LEFT_ENABLE, OUTPUT);
  pinMode(MOTOR_RIGHT_ENABLE, OUTPUT);
  pinMode(MOTOR_LEFT_IN1, OUTPUT);
  pinMode(MOTOR_LEFT_IN2, OUTPUT);
  pinMode(MOTOR_RIGHT_IN1, OUTPUT);
  pinMode(MOTOR_RIGHT_IN2, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LIGHT_PIN, OUTPUT);

  steering.attach(STEERING_SERVO_PIN);
  steering.write(STEERING_CENTER);
  digitalWrite(BUZZER_PIN, LOW);
  digitalWrite(LIGHT_PIN, LOW);
  stopMotors();

  bluetooth.begin(9600);
  lastDriveCommandAt = millis();
}

void loop() {
  while (bluetooth.available() > 0) {
    const char command = static_cast<char>(bluetooth.read());
    if (command != '\r' && command != '\n') {
      handleCommand(command);
    }
  }

  // The phone sends movement heartbeats while a direction is held.
  if (motorsMoving && millis() - lastDriveCommandAt > DRIVE_TIMEOUT_MS) {
    stopMotors();
  }
  if (buzzerOn && millis() - lastBuzzerCommandAt > 800) {
    digitalWrite(BUZZER_PIN, LOW);
    buzzerOn = false;
  }
}
