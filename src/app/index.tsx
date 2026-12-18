import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import type { BluetoothDevice } from 'react-native-bluetooth-classic';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PermissionsAndroid } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type PairedDevice = Pick<BluetoothDevice, 'address' | 'name'>;

const COLORS = {
  background: '#0B1118',
  panel: '#121C26',
  panelRaised: '#182532',
  border: '#253644',
  text: '#F3F7FA',
  muted: '#8EA2B2',
  green: '#52E0A1',
  orange: '#FFB454',
  red: '#FF6B6B',
};

export default function ControllerScreen() {
  const [pairedDevices, setPairedDevices] = useState<PairedDevice[]>([]);
  const [activeDevice, setActiveDevice] = useState<BluetoothDevice | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isDeviceModalVisible, setDeviceModalVisible] = useState(false);
  const [isLoadingDevices, setLoadingDevices] = useState(false);
  const [isConnecting, setConnecting] = useState(false);
  const [lightOn, setLightOn] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const commandQueue = useRef<Promise<void>>(Promise.resolve());
  const driveHeartbeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const buzzerHeartbeat = useRef<ReturnType<typeof setInterval> | null>(null);
  const disconnectSubscription = useRef<{ remove: () => void } | null>(null);
  const currentDriveCommand = useRef<'F' | 'B' | null>(null);

  const sendCommand = useCallback((command: string): Promise<boolean> => {
    const device = activeDevice;
    if (!device || !isConnected) return Promise.resolve(false);

    const nextWrite = commandQueue.current.then(async () => {
      const written = await device.write(`${command}\n`);
      if (!written) throw new Error('The Arduino did not accept the command.');
    });

    commandQueue.current = nextWrite.catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : 'Bluetooth command failed.';
      setErrorMessage(detail);
    });

    return nextWrite.then(
      () => true,
      (error: unknown) => {
        const detail = error instanceof Error ? error.message : 'Bluetooth command failed.';
        setErrorMessage(detail);
        return false;
      },
    );
  }, [activeDevice, isConnected]);

  const stopDriveHeartbeat = useCallback(() => {
    if (driveHeartbeat.current) {
      clearInterval(driveHeartbeat.current);
      driveHeartbeat.current = null;
    }
    currentDriveCommand.current = null;
  }, []);

  const startDriving = useCallback((command: 'F' | 'B') => {
    if (!isConnected) return;
    stopDriveHeartbeat();
    currentDriveCommand.current = command;
    void sendCommand(command);
    driveHeartbeat.current = setInterval(() => {
      if (currentDriveCommand.current) void sendCommand(currentDriveCommand.current);
    }, 250);
  }, [isConnected, sendCommand, stopDriveHeartbeat]);

  const stopDriving = useCallback(() => {
    stopDriveHeartbeat();
    void sendCommand('S');
  }, [sendCommand, stopDriveHeartbeat]);

  const stopBuzzerHeartbeat = useCallback(() => {
    if (buzzerHeartbeat.current) {
      clearInterval(buzzerHeartbeat.current);
      buzzerHeartbeat.current = null;
    }
  }, []);

  const startBuzzer = useCallback(() => {
    if (!isConnected) return;
    stopBuzzerHeartbeat();
    void sendCommand('H');
    buzzerHeartbeat.current = setInterval(() => void sendCommand('H'), 250);
  }, [isConnected, sendCommand, stopBuzzerHeartbeat]);

  const stopBuzzer = useCallback(() => {
    stopBuzzerHeartbeat();
    void sendCommand('h');
  }, [sendCommand, stopBuzzerHeartbeat]);

  const getBluetoothModule = useCallback(async () => {
    if (Platform.OS !== 'android') {
      throw new Error('HC-05 and HC-06 classic Bluetooth modules are supported on Android only.');
    }

    const bluetooth = (await import('react-native-bluetooth-classic')).default;
    if (Platform.Version >= 31) {
      const permission = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        {
          title: 'Allow Bluetooth access',
          message: 'Bluetooth access is needed to connect to your Arduino car.',
          buttonPositive: 'Allow',
          buttonNegative: 'Cancel',
        },
      );
      if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
        throw new Error('Bluetooth permission was not granted.');
      }
    }
    return bluetooth;
  }, []);

  const loadPairedDevices = useCallback(async () => {
    setErrorMessage('');
    setLoadingDevices(true);
    try {
      const bluetooth = await getBluetoothModule();
      const enabled = await bluetooth.isBluetoothEnabled();
      if (!enabled) {
        const enabledByUser = await bluetooth.requestBluetoothEnabled();
        if (!enabledByUser) {
          throw new Error('Turn on Bluetooth to find your paired car module.');
        }
      }
      const devices = await bluetooth.getBondedDevices();
      setPairedDevices(devices);
      if (devices.length === 0) {
        setErrorMessage('No paired devices found. Pair HC-05/HC-06 in Android Bluetooth settings first.');
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not load paired Bluetooth devices.');
    } finally {
      setLoadingDevices(false);
    }
  }, [getBluetoothModule]);

  const openDevicePicker = useCallback(() => {
    setDeviceModalVisible(true);
    void loadPairedDevices();
  }, [loadPairedDevices]);

  const connectToDevice = useCallback(async (device: PairedDevice) => {
    setConnecting(true);
    setErrorMessage('');
    try {
      const bluetooth = await getBluetoothModule();
      const connectedDevice = await bluetooth.connectToDevice(device.address);
      disconnectSubscription.current?.remove();
      disconnectSubscription.current = bluetooth.onDeviceDisconnected(({ device: disconnectedDevice }) => {
        if (disconnectedDevice.address !== connectedDevice.address) return;
        stopDriveHeartbeat();
        stopBuzzerHeartbeat();
        disconnectSubscription.current?.remove();
        disconnectSubscription.current = null;
        setActiveDevice(null);
        setIsConnected(false);
        setLightOn(false);
        setErrorMessage('Bluetooth disconnected. The Arduino will stop the motors automatically.');
      });
      setActiveDevice(connectedDevice);
      setIsConnected(true);
      setDeviceModalVisible(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not connect to the selected device.');
    } finally {
      setConnecting(false);
    }
  }, [getBluetoothModule, stopBuzzerHeartbeat, stopDriveHeartbeat]);

  const disconnect = useCallback(async () => {
    stopDriveHeartbeat();
    stopBuzzerHeartbeat();
    disconnectSubscription.current?.remove();
    disconnectSubscription.current = null;
    if (activeDevice && isConnected) {
      try {
        await activeDevice.write('S\n');
        await activeDevice.write('C\n');
        await activeDevice.write('h\n');
        await activeDevice.disconnect();
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : 'Could not disconnect cleanly.');
      }
    }
    setActiveDevice(null);
    setIsConnected(false);
    setLightOn(false);
  }, [activeDevice, isConnected, stopBuzzerHeartbeat, stopDriveHeartbeat]);

  useEffect(() => () => {
    if (driveHeartbeat.current) clearInterval(driveHeartbeat.current);
    if (buzzerHeartbeat.current) clearInterval(buzzerHeartbeat.current);
    disconnectSubscription.current?.remove();
  }, []);

  const toggleLight = useCallback(async () => {
    if (!isConnected) return;
    const nextValue = !lightOn;
    if (await sendCommand('T')) setLightOn(nextValue);
  }, [isConnected, lightOn, sendCommand]);

  const renderMoveButton = (
    label: string,
    icon: keyof typeof Ionicons.glyphMap,
    command: 'F' | 'B' | 'L' | 'R',
    isDrive = false,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={!isConnected}
      onPressIn={() => {
        if (isDrive && (command === 'F' || command === 'B')) startDriving(command);
        else void sendCommand(command);
      }}
      onPressOut={() => {
        if (isDrive) stopDriving();
        else void sendCommand('C');
      }}
      style={({ pressed }) => [
        styles.directionButton,
        pressed && isConnected && styles.directionButtonPressed,
        !isConnected && styles.disabledControl,
      ]}
    >
      <Ionicons name={icon} size={29} color={isConnected ? COLORS.text : COLORS.muted} />
      <Text style={styles.directionLabel}>{label}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.kicker}>ARDUINO RC</Text>
            <Text style={styles.title}>Car controller</Text>
          </View>
          <View style={styles.connectionBadge}>
            <View style={[styles.statusDot, isConnected ? styles.connectedDot : styles.disconnectedDot]} />
            <Text style={styles.connectionBadgeText}>{isConnected ? 'CONNECTED' : 'OFFLINE'}</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={isConnected ? disconnect : openDevicePicker}
          style={({ pressed }) => [styles.deviceCard, pressed && styles.cardPressed]}
        >
          <View style={styles.bluetoothIcon}>
            <Ionicons name="bluetooth" size={23} color={COLORS.green} />
          </View>
          <View style={styles.deviceText}>
            <Text style={styles.deviceName}>{isConnected ? activeDevice?.name || 'Arduino car' : 'Connect your car'}</Text>
            <Text style={styles.deviceHint}>
              {isConnected ? 'Tap to disconnect safely' : 'Pair HC-05 / HC-06, then tap to connect'}
            </Text>
          </View>
          <Ionicons name={isConnected ? 'close-circle-outline' : 'chevron-forward'} size={22} color={COLORS.muted} />
        </Pressable>

        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={18} color={COLORS.orange} />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {Platform.OS !== 'android' ? (
          <View style={styles.noticeCard}>
            <Ionicons name="information-circle-outline" size={20} color={COLORS.orange} />
            <Text style={styles.noticeText}>HC-05/HC-06 classic Bluetooth works with Android phones, not iPhone or web.</Text>
          </View>
        ) : null}

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Drive</Text>
          <Text style={styles.sectionHint}>Hold to move · release to stop</Text>
        </View>

        <View style={styles.controlPanel}>
          <View style={styles.dpad}>
            {renderMoveButton('Forward', 'chevron-up', 'F', true)}
            <View style={styles.middleRow}>
              {renderMoveButton('Left', 'chevron-back', 'L')}
              <View style={styles.steeringCenter}>
                <Ionicons name="car-sport-outline" size={34} color={COLORS.green} />
                <Text style={styles.steeringHint}>STEER</Text>
              </View>
              {renderMoveButton('Right', 'chevron-forward', 'R')}
            </View>
            {renderMoveButton('Reverse', 'chevron-down', 'B', true)}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Emergency stop"
            disabled={!isConnected}
            onPress={() => {
              stopDriving();
              void sendCommand('C');
            }}
            style={({ pressed }) => [styles.stopButton, pressed && styles.stopButtonPressed, !isConnected && styles.disabledControl]}
          >
            <Ionicons name="hand-left-outline" size={18} color={COLORS.red} />
            <Text style={styles.stopButtonText}>STOP</Text>
          </Pressable>
        </View>

        <View style={styles.actionRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={lightOn ? 'Turn lights off' : 'Turn lights on'}
            disabled={!isConnected}
            onPress={() => void toggleLight()}
            style={({ pressed }) => [styles.actionButton, lightOn && styles.actionButtonActive, pressed && styles.cardPressed, !isConnected && styles.disabledControl]}
          >
            <Ionicons name={lightOn ? 'flashlight' : 'flashlight-outline'} size={23} color={lightOn ? COLORS.orange : COLORS.text} />
            <Text style={styles.actionButtonTitle}>Lights</Text>
            <Text style={styles.actionButtonCaption}>{lightOn ? 'ON' : 'OFF'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hold to sound the buzzer"
            disabled={!isConnected}
            onPressIn={startBuzzer}
            onPressOut={stopBuzzer}
            style={({ pressed }) => [styles.actionButton, pressed && styles.actionButtonActive, !isConnected && styles.disabledControl]}
          >
            <Ionicons name="volume-high-outline" size={23} color={COLORS.text} />
            <Text style={styles.actionButtonTitle}>Beep</Text>
            <Text style={styles.actionButtonCaption}>HOLD</Text>
          </Pressable>
        </View>

        <View style={styles.wiringCard}>
          <View style={styles.wiringHeader}>
            <View>
              <Text style={styles.sectionTitle}>Uno pinout</Text>
              <Text style={styles.sectionHint}>L298N · HC-05 · steering servo</Text>
            </View>
            <View style={styles.gpioTag}><Text style={styles.gpioTagText}>GPIO MAP</Text></View>
          </View>
          <View style={styles.pinGrid}>
            <PinRow label="HC-05 RX / TX" value="D3 / D2" />
            <PinRow label="L298N ENA / ENB" value="D5 / D6 (PWM)" />
            <PinRow label="L298N IN1–IN4" value="D7, D8, D10, D11" />
            <PinRow label="Steering servo" value="D9" />
            <PinRow label="LED / buzzer" value="D12 / D4" />
          </View>
          <Text style={styles.wiringFootnote}>
            Motors need the L298N driver. Use a separate 5V supply for the servo and join all grounds. Use a voltage divider from Uno D3 to HC-05 RX.
          </Text>
        </View>

        <Text style={styles.footerText}>Keep the car raised while testing the wheels for the first time.</Text>
      </ScrollView>

      <Modal
        animationType="slide"
        transparent
        visible={isDeviceModalVisible}
        onRequestClose={() => setDeviceModalVisible(false)}
      >
        <View style={styles.modalScrim}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Paired devices</Text>
                <Text style={styles.modalSubtitle}>Choose your HC-05 or HC-06 module</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setDeviceModalVisible(false)}>
                <Ionicons name="close" size={25} color={COLORS.muted} />
              </Pressable>
            </View>

            {isLoadingDevices || isConnecting ? (
              <View style={styles.loadingState}>
                <ActivityIndicator color={COLORS.green} />
                <Text style={styles.loadingText}>{isConnecting ? 'Connecting…' : 'Checking paired devices…'}</Text>
              </View>
            ) : pairedDevices.length > 0 ? pairedDevices.map((device) => (
              <Pressable
                key={device.address}
                accessibilityRole="button"
                onPress={() => void connectToDevice(device)}
                style={({ pressed }) => [styles.pairedDeviceRow, pressed && styles.cardPressed]}
              >
                <Ionicons name="bluetooth" size={20} color={COLORS.green} />
                <View style={styles.deviceText}>
                  <Text style={styles.pairedDeviceName}>{device.name || 'Bluetooth device'}</Text>
                  <Text style={styles.pairedDeviceAddress}>{device.address}</Text>
                </View>
                <Ionicons name="chevron-forward" size={19} color={COLORS.muted} />
              </Pressable>
            )) : (
              <View style={styles.emptyState}>
                <Ionicons name="bluetooth-outline" size={34} color={COLORS.muted} />
                <Text style={styles.emptyTitle}>{errorMessage ? 'Could not load paired devices' : 'No paired car module yet'}</Text>
                <Text style={styles.emptyText}>
                  {errorMessage || 'Pair HC-05/HC-06 from Android Settings first. Common pairing PINs are 1234 or 0000.'}
                </Text>
              </View>
            )}

            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  try {
                    if (Platform.OS === 'android') {
                      const { default: bluetooth } = await import('react-native-bluetooth-classic');
                      bluetooth.openBluetoothSettings();
                    } else {
                      Alert.alert('Android required', 'HC-05/HC-06 classic Bluetooth is supported on Android.');
                    }
                  } catch (error) {
                    setErrorMessage(error instanceof Error ? error.message : 'Could not open Bluetooth settings.');
                  }
                }}
                style={styles.settingsButton}
              >
                <Text style={styles.settingsButtonText}>Open Bluetooth settings</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => void loadPairedDevices()} style={styles.refreshButton}>
                <Ionicons name="refresh" size={17} color={COLORS.background} />
                <Text style={styles.refreshButtonText}>Refresh</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function PinRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.pinRow}>
      <Text style={styles.pinLabel}>{label}</Text>
      <Text style={styles.pinValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 34, gap: 18 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kicker: { color: COLORS.green, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  title: { color: COLORS.text, fontSize: 27, fontWeight: '800', marginTop: 3 },
  connectionBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 11, paddingVertical: 8 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  connectedDot: { backgroundColor: COLORS.green },
  disconnectedDot: { backgroundColor: COLORS.orange },
  connectionBadgeText: { color: COLORS.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  deviceCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.panel },
  cardPressed: { opacity: 0.72 },
  bluetoothIcon: { width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C3B35' },
  deviceText: { flex: 1, gap: 3 },
  deviceName: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  deviceHint: { color: COLORS.muted, fontSize: 12 },
  errorBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#30251A' },
  errorText: { color: '#FFD29B', flex: 1, fontSize: 12, lineHeight: 18 },
  noticeCard: { flexDirection: 'row', gap: 9, padding: 12, borderRadius: 12, backgroundColor: '#30251A' },
  noticeText: { flex: 1, color: '#FFD29B', fontSize: 12, lineHeight: 18 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 2 },
  sectionTitle: { color: COLORS.text, fontSize: 17, fontWeight: '700' },
  sectionHint: { color: COLORS.muted, fontSize: 11 },
  controlPanel: { alignItems: 'center', gap: 15, paddingVertical: 18, borderWidth: 1, borderColor: COLORS.border, borderRadius: 22, backgroundColor: COLORS.panel },
  dpad: { alignItems: 'center', gap: 10 },
  directionButton: { width: 86, height: 70, alignItems: 'center', justifyContent: 'center', gap: 1, borderWidth: 1, borderColor: '#304455', borderRadius: 18, backgroundColor: COLORS.panelRaised },
  directionButtonPressed: { backgroundColor: '#244C42', borderColor: COLORS.green },
  disabledControl: { opacity: 0.42 },
  directionLabel: { color: COLORS.muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  middleRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  steeringCenter: { width: 75, alignItems: 'center', gap: 3 },
  steeringHint: { color: COLORS.muted, fontSize: 8, fontWeight: '800', letterSpacing: 1.5 },
  stopButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, width: 154, height: 43, borderWidth: 1, borderColor: '#6B363D', borderRadius: 14, backgroundColor: '#321E26' },
  stopButtonPressed: { backgroundColor: '#51232D' },
  stopButtonText: { color: COLORS.red, fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  actionRow: { flexDirection: 'row', gap: 12 },
  actionButton: { flex: 1, minHeight: 92, justifyContent: 'center', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: COLORS.border, borderRadius: 17, backgroundColor: COLORS.panel },
  actionButtonActive: { backgroundColor: '#332A1E', borderColor: '#745329' },
  actionButtonTitle: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  actionButtonCaption: { color: COLORS.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  wiringCard: { padding: 16, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.panel, gap: 13 },
  wiringHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gpioTag: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: '#1C3B35' },
  gpioTagText: { color: COLORS.green, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  pinGrid: { gap: 10 },
  pinRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pinLabel: { color: COLORS.muted, fontSize: 12 },
  pinValue: { color: COLORS.text, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  wiringFootnote: { paddingTop: 12, borderTopWidth: 1, borderTopColor: COLORS.border, color: COLORS.muted, fontSize: 11, lineHeight: 17 },
  footerText: { color: COLORS.muted, fontSize: 11, textAlign: 'center', marginTop: -4 },
  modalScrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.65)' },
  modalCard: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 30, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.panel },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  modalTitle: { color: COLORS.text, fontSize: 20, fontWeight: '800' },
  modalSubtitle: { color: COLORS.muted, fontSize: 12, marginTop: 4 },
  loadingState: { minHeight: 130, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: COLORS.muted, fontSize: 13 },
  pairedDeviceRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  pairedDeviceName: { color: COLORS.text, fontSize: 14, fontWeight: '700' },
  pairedDeviceAddress: { color: COLORS.muted, fontSize: 11, marginTop: 3 },
  emptyState: { minHeight: 145, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  emptyTitle: { color: COLORS.text, fontWeight: '700', fontSize: 14, textAlign: 'center' },
  emptyText: { color: COLORS.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  modalActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 17 },
  settingsButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: 13 },
  settingsButtonText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  refreshButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 13, minHeight: 44, borderRadius: 13, backgroundColor: COLORS.green },
  refreshButtonText: { color: COLORS.background, fontSize: 12, fontWeight: '800' },
});
