import { useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/Text";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, QrCode, X } from "lucide-react-native";
import { step } from "@/lib/doorlog";
import { color, font, radius } from "@/theme";
import { useT } from "@/lib/lang";

/**
 * "Scan my KIDS card" (6 Dec 2026): the QR printed on every SET admit card
 * fills in the User ID, so nobody has to read nine small digits off a card.
 * 348 wrong User IDs were typed in a fortnight in November.
 *
 * The QR is the card's portal address, signed by generate_admit_cards.py:
 *   https://www.kidskolkata.org/portal?id=<9 digits>&t=<signature>
 * Only the id is taken here. The signature is not checked on the phone (that
 * needs the secret) and does not need to be: a User ID is still only a
 * number, and what opens an account is the date of birth or a password that
 * comes after it, exactly as when the number is typed.
 *
 * The camera opens only when the child taps, never on arrival, for the same
 * reason as the exam check-in: a permission prompt that appears by itself is
 * one a nervous child refuses.
 */
const CARD = /kidskolkata\.org\/portal\?(?:[^#\s]*&)?id=(\d{9})(?:[&#]|$)/i;

export function uidFromCard(text: string): string | null {
  return CARD.exec(text.trim())?.[1] ?? null;
}

export default function CardScan({ onUid, screen }: { onUid: (uid: string) => void; screen: string }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const done = useRef(false);

  async function start() {
    setSaid(null);
    done.current = false;
    step(`${screen}.card`, "open");
    const p = permission?.granted ? permission : await requestPermission();
    if (!p.granted) {
      step(`${screen}.card`, "denied");
      setSaid(t("The camera is not allowed. Type the 9 digits from your card instead."));
      return;
    }
    setOpen(true);
  }

  const onScan = (r: BarcodeScanningResult) => {
    if (done.current) return;
    const uid = uidFromCard(r.data ?? "");
    if (!uid) {
      setSaid(t("That QR is not from a KIDS card. Point at the QR on your KIDS card (admit card)."));
      return;
    }
    done.current = true;
    step(`${screen}.card`, "ok");
    setOpen(false);
    setSaid(null);
    onUid(uid);
  };

  return (
    <>
      <Pressable onPress={start} style={st.button} accessibilityRole="button" accessibilityLabel={t("Scan the QR code on my KIDS card")}>
        <QrCode size={22} color={color.maroon} />
        <View style={{ flex: 1 }}>
          <Text style={st.buttonTitle}>{t("Scan my KIDS card")}</Text>
          <Text style={st.buttonLine}>{t("The QR code on your admit card fills in your User ID")}</Text>
        </View>
        <Camera size={18} color={color.maroon} />
      </Pressable>
      {said && !open ? <Text style={st.said}>{said}</Text> : null}

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[st.frame, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 16 }]}>
          <View style={st.top}>
            <Text style={st.title}>{t("Scan your KIDS card")}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel={t("Close the camera")}>
              <X size={26} color={color.cream} />
            </Pressable>
          </View>
          <View style={st.view}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={onScan}
            />
            <View style={[st.corner, { top: 12, left: 12, borderTopWidth: 3, borderLeftWidth: 3 }]} />
            <View style={[st.corner, { top: 12, right: 12, borderTopWidth: 3, borderRightWidth: 3 }]} />
            <View style={[st.corner, { bottom: 12, left: 12, borderBottomWidth: 3, borderLeftWidth: 3 }]} />
            <View style={[st.corner, { bottom: 12, right: 12, borderBottomWidth: 3, borderRightWidth: 3 }]} />
          </View>
          <Text style={st.hint}>{t("Hold the card flat. Put the square QR code on it inside the frame.")}</Text>
          {said ? <Text style={[st.hint, { color: color.goldLight }]}>{said}</Text> : null}
        </View>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: color.maroon,
    backgroundColor: "#FFFFFF",
  },
  buttonTitle: { fontFamily: font.bodyBold, fontSize: 16, color: color.maroon },
  buttonLine: { fontFamily: font.body, fontSize: 12.5, color: "#6B5B5D" },
  said: { fontFamily: font.body, fontSize: 13, lineHeight: 19, color: color.maroon },
  frame: { flex: 1, backgroundColor: "#170A0D", paddingHorizontal: 20, gap: 16 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: font.display, fontSize: 24, color: color.cream },
  view: { width: "100%", aspectRatio: 1, maxWidth: 360, alignSelf: "center", borderRadius: radius.xl, overflow: "hidden", backgroundColor: "#2A1418" },
  corner: { position: "absolute", width: 36, height: 36, borderColor: color.gold },
  hint: { fontFamily: font.body, fontSize: 14, lineHeight: 20, color: "#C9B8B0", textAlign: "center" },
});
