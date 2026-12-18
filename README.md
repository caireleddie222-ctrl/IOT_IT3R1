<<<<<<< HEAD
# Arduino Car Remote

An Android Bluetooth Classic remote for an Arduino Uno RC car using an HC-05/HC-06, an L298N motor driver, and a steering servo. The app includes a safe hold-to-drive controller, steering, lights, a buzzer, and the matching Uno pinout.

## App setup

The Bluetooth library includes native Android code, so Expo Go cannot connect to the car. Build and install a development client:

```bash
npm install
npx expo prebuild
npx expo run:android
npx expo start
```

Use an Android phone. HC-05/HC-06 modules use Bluetooth Classic and are not supported by this app on iPhone or web. Pair the module in Android Bluetooth settings first (common PINs are `1234` or `0000`), then open the app and connect to the paired module.

On this Windows setup with JDK 25, set `$env:JAVA_TOOL_OPTIONS = '--enable-native-access=ALL-UNNAMED'` in PowerShell before building.

## Arduino Uno wiring

| Part | Uno / power connection |
| --- | --- |
| HC-05/HC-06 TXD | D2 (SoftwareSerial RX) |
| HC-05/HC-06 RXD | D3 (SoftwareSerial TX), through a voltage divider |
| L298N ENA / ENB | D5 / D6 (PWM) |
| L298N IN1 / IN2 | D7 / D8 |
| L298N IN3 / IN4 | D10 / D11 |
| Steering servo signal | D9 |
| LED signal | D12 |
| Active buzzer signal | D4 |
| Grounds | Uno, Bluetooth module, L298N, and servo supply grounds joined |

Power the drive motors from the L298N motor supply. Power the steering servo from a suitable separate regulated 5V supply; do not power the servo from an Uno GPIO pin. Join the external supply ground to Uno GND. If using a bare LED, add a 220–330 ohm series resistor. Drive a buzzer that draws more than a GPIO pin can supply through a transistor.

Uno TX is 5V while HC-05/HC-06 RX is 3.3V logic: use a divider (for example 1k ohm from D3 to module RXD and 2k ohm from module RXD to GND). Many breakout boards accept 5V on VCC; a bare Bluetooth module may not, so check its board specifications.

If using L298N PWM speed control, remove the ENA/ENB jumpers and wire those inputs to D5/D6. Check the motor-driver board instructions before changing its jumpers or power wiring.

Upload [`arduino/ArduinoCarController.ino`](./arduino/ArduinoCarController.ino) to the Uno. The sketch expects the HC-05/HC-06 serial link at 9600 baud.

## Bluetooth command protocol

Commands are ASCII characters terminated by a newline:

| Command | Action |
| --- | --- |
| `F` / `B` | Drive forward / backward |
| `S` | Stop both drive motors |
| `L` / `R` / `C` | Steer left / right / center |
| `T` | Toggle the light |
| `H` / `h` | Buzzer on / off |

While a drive or beep button is held, the app sends heartbeats. The Arduino sketch stops the drive motors if movement heartbeats stop and turns the buzzer off if its heartbeat stops, including when Bluetooth is lost.
=======
# IOT_IT3R1
>>>>>>> c0f73fca7abe166032116f042affc5c7b127afef
