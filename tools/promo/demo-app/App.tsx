// Small notes app used in the nsh-devtools promo video and site screenshots.
// It looks like a real app and has a few deliberate, realistic defects:
//   - 14x14 "Pin" button (target-size error) and 20x20 "Sort" button (warning)
//   - 36x28 icon button with no accessible name (unnamed-interactive error)
//   - "Edited 2 minutes ago" in #b0b0b0 on white (contrast 2.17:1 error)
//   - "Saved just now" toast positioned past the right edge (off-window error)
//   - low-contrast muted-foreground theme token (token-contrast errors)
//   - second card shifted down 2pt (near-misalignment warning)
import { Text, View, mount } from "nsh";

const PAPER = "#f6f3ec";
const SIDEBAR = "#efe9dc";
const SURFACE = "#ffffff";
const INK = "#1f2933";
const MUTED = "#5c6470";
const BORDER = "#e4ded2";
const ACCENT = "#1f6f5c";
const ACCENT_SOFT = "#e3f1ec";

function NavItem(props: { label: string; active?: boolean }) {
  return (
    <View
      style={{
        paddingLeft: 12,
        paddingRight: 12,
        paddingTop: 9,
        paddingBottom: 9,
        borderRadius: 10,
        backgroundColor: props.active ? SURFACE : SIDEBAR,
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: props.active ? 600 : 400, color: props.active ? INK : MUTED }}>
        {props.label}
      </Text>
    </View>
  );
}

function Chip(props: { label: string; active?: boolean }) {
  return (
    <View
      style={{
        paddingLeft: 14,
        paddingRight: 14,
        paddingTop: 7,
        paddingBottom: 7,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: props.active ? ACCENT : BORDER,
        backgroundColor: props.active ? ACCENT_SOFT : SURFACE,
      }}
    >
      <Text style={{ fontSize: 13, fontWeight: props.active ? 600 : 400, color: props.active ? ACCENT : MUTED }}>
        {props.label}
      </Text>
    </View>
  );
}

function NoteCard(props: { title: string; body: string; meta: string; offset?: number; bodyColor?: string }) {
  return (
    <View
      style={{
        flex: 1,
        height: 176,
        marginTop: props.offset ?? 0,
        padding: 16,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: BORDER,
        backgroundColor: SURFACE,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ACCENT }} />
        <Text style={{ fontSize: 16, fontWeight: 600, color: INK }}>{props.title}</Text>
      </View>
      <Text style={{ fontSize: 13, fontWeight: 400, color: props.bodyColor ?? MUTED }}>{props.body}</Text>
      <View style={{ flex: 1 }} />
      <Text style={{ fontSize: 11, fontWeight: 400, color: MUTED }}>{props.meta}</Text>
    </View>
  );
}

function Fieldnotes() {
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: PAPER }}>
      <View
        style={{
          width: 220,
          padding: 20,
          gap: 6,
          backgroundColor: SIDEBAR,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 18 }}>
          <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: ACCENT }} />
          <Text style={{ fontSize: 18, fontWeight: 700, color: INK }}>Fieldnotes</Text>
        </View>
        <NavItem label="All notes" active />
        <NavItem label="Pinned" />
        <NavItem label="Work" />
        <NavItem label="Ideas" />
        <NavItem label="Archive" />
        <NavItem label="Trash" />
        <View style={{ flex: 1 }} />
        <View
          style={{
            padding: 12,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: BORDER,
            backgroundColor: PAPER,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: 600, color: INK }}>12 notes</Text>
          <Text style={{ fontSize: 11, fontWeight: 400, color: MUTED }}>Synced just now</Text>
        </View>
      </View>

      <View style={{ flex: 1, padding: 24, gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 26, fontWeight: 700, color: INK }}>All notes</Text>
            <Text style={{ fontSize: 13, fontWeight: 400, color: MUTED }}>
              Everything you wrote, newest first.
            </Text>
          </View>
          <View style={{ flex: 1 }} />
          <View
            role="button"
            accessibilityLabel="New note"
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingLeft: 16,
              paddingRight: 16,
              paddingTop: 10,
              paddingBottom: 10,
              borderRadius: 10,
              backgroundColor: ACCENT,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: 600, color: "#ffffff" }}>New note</Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Chip label="All" active />
          <Chip label="Work" />
          <Chip label="Ideas" />
          <View style={{ flex: 1 }} />
          {/* target-size: 14x14, error below 16pt */}
          <View
            role="button"
            accessibilityLabel="Pin"
            style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: "#8a8f98" }}
          />
          {/* target-size: 20x20, warning below 24pt */}
          <View
            role="button"
            accessibilityLabel="Sort"
            style={{ width: 20, height: 20, borderRadius: 5, backgroundColor: "#8a8f98" }}
          />
          {/* unnamed-interactive: 36x28 icon button with no label */}
          <View
            role="button"
            style={{ width: 36, height: 28, borderRadius: 8, backgroundColor: "#8a8f98" }}
          />
        </View>

        <View style={{ flexDirection: "row", gap: 14 }}>
          <NoteCard
            title="Groceries"
            body="Oat milk, lemons, bread, coffee beans."
            meta="Edited 2 minutes ago"
            bodyColor="#b0b0b0"
          />
          {/* near-misalignment: same height, top edge 2pt lower */}
          <NoteCard
            title="Launch notes"
            body="Ship the linter, film the demo, write the docs."
            meta="Edited 18 minutes ago"
            offset={2}
          />
          <NoteCard
            title="Reading list"
            body="The Design of Everyday Things, Refactoring UI."
            meta="Edited yesterday"
          />
        </View>

        <View style={{ flexDirection: "row", gap: 14, marginTop: 2 }}>
          <NoteCard
            title="Field work"
            body="Measure the trail signs on Saturday."
            meta="Edited Monday"
          />
          <NoteCard
            title="Tea order"
            body="Genmaicha, hojicha, one small kyusu."
            meta="Edited Sunday"
          />
          <NoteCard
            title="Ideas"
            body="A tiny linter that catches what tests miss."
            meta="Edited last week"
          />
        </View>
      </View>

      {/* off-window: the toast extends past the 900x640 window on the right */}
      <View
        style={{
          position: "absolute",
          left: 750,
          top: 612,
          width: 190,
          height: 38,
          borderRadius: 20,
          backgroundColor: ACCENT,
        }}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 13, fontWeight: 600, color: "#ffffff" }}>Saved just now</Text>
        </View>
      </View>
    </View>
  );
}

mount(Fieldnotes);
