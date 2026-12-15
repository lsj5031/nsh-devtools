// Small nsh app with deliberate layout/style defects, used to check that each
// nsh-uicheck rule fires. It is headless-friendly (no Rust crate, no native
// modules).
import { Text, View, mount } from "nsh";

function Demo() {
  return (
    <View style={{ flex: 1, backgroundColor: "#ffffff", padding: 12, alignItems: "flex-start" }}>
      {/* target-size: 14x14 (error) and 20x20 (warning); unnamed-interactive on the 3rd */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View role="button" accessibilityLabel="Tiny" style={{ width: 14, height: 14, backgroundColor: "#005fb8" }} />
        <View role="button" accessibilityLabel="Small" style={{ width: 20, height: 20, backgroundColor: "#005fb8" }} />
        <View role="button" style={{ width: 36, height: 28, backgroundColor: "#005fb8" }} />
      </View>

      {/* contrast: #b0b0b0 on #ffffff is about 2.2:1 */}
      <Text style={{ color: "#b0b0b0", fontSize: 15, marginTop: 8 }}>Low contrast 15px label</Text>

      {/* type-scale: 17 px is not on the default type scale */}
      <Text style={{ color: "#1a1a1a", fontSize: 17, marginTop: 8 }}>Off scale 17px label</Text>

      {/* grid-spacing: gap 7 off the 4pt grid; padding-symmetry: left 16 right 6 */}
      <View style={{ flexDirection: "row", gap: 7, paddingLeft: 16, paddingRight: 6, paddingTop: 8, paddingBottom: 8, marginTop: 12, backgroundColor: "#f3f3f3" }}>
        <Text style={{ color: "#1a1a1a", fontSize: 13 }}>Asymmetric</Text>
        <Text style={{ color: "#1a1a1a", fontSize: 13 }}>Padding</Text>
      </View>

      {/* near-misalignment: same-size row siblings, top edges differ by 2 */}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        <View style={{ width: 64, height: 28, backgroundColor: "#eaeaea" }} />
        <View style={{ width: 64, height: 28, marginTop: 2, backgroundColor: "#eaeaea" }} />
      </View>

      {/* sibling-overlap: overlays the padded row without containing it */}
      <View role="button" accessibilityLabel="Overlay" style={{ position: "absolute", left: 30, top: 84, width: 40, height: 32, backgroundColor: "#c42b1c" }} />

      {/* clipped: interactive child wider than its overflow-hidden parent */}
      <View style={{ width: 80, height: 24, overflow: "hidden", marginTop: 12, backgroundColor: "#eeeeee" }}>
        <View role="button" accessibilityLabel="Clipped control" style={{ width: 160, height: 24, backgroundColor: "#005fb8" }} />
      </View>

      {/* off-window: unclipped view extends past the 420x320 viewport */}
      <View style={{ position: "absolute", left: 380, top: 300, width: 80, height: 40, backgroundColor: "#005fb8" }} />
    </View>
  );
}

mount(Demo);
