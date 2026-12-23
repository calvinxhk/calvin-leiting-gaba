import React from "react";
import { View } from "react-native";
import { ActionRow } from "./action-row";
import { Totals } from "./entry";
import { setHostProfile } from "./hosts";
import { Icon } from "./icons";
import { InlineTitle, useInlineRename } from "./inline-title";
import type { Config } from "./model";
import type { SidebarLine } from "./sidebar";
import { T, row, useColors, useSizes } from "./ui";

// The head of a host's section when the sidebar leads with hosts. It reads as
// a divider: a rule above, the machine's name in small caps weight, and the
// same totals a project row carries.
export function HostSection({
  line,
  config,
  current,
  saving,
  save,
  triage,
}: {
  line: SidebarLine;
  config: Config;
  current: boolean;
  saving: boolean;
  save: (config: Config) => Promise<boolean>;
  triage: boolean;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { n, folded, index } = line;
  const fold = () => {
    if (!saving)
      void save({ ...config, fold: { ...config.fold, [n.key]: !folded } });
  };
  const { editing, remember, start, stop } = useInlineRename(
    folded,
    saving,
    fold,
  );
  const id = n.h?.serverId;
  const icons = (
    <>
      <Icon name={folded ? "right" : "down"} color={colors.foregroundMuted} />
      <Icon
        name="host"
        role="symbol"
        color={current ? colors.accentText : colors.foregroundMuted}
      />
    </>
  );
  return (
    <View
      style={{
        marginTop: index ? 12 : 0,
        paddingTop: index ? 6 : 0,
        borderTopWidth: index ? 1 : 0,
        borderColor: colors.border,
      }}
    >
      {editing && id ? (
        <View style={{ ...row, minHeight: sizes.hit, paddingHorizontal: 6 }}>
          {icons}
          <InlineTitle
            label={"主机名称 " + n.name}
            value={n.name}
            size={sizes.control}
            limit={28}
            // The alias this device shows for the host, as in 主机管理.
            save={async (alias) => {
              const { note = "", pinned = false } =
                config.hostProfiles[id] ?? {};
              const saved = await save(
                setHostProfile(config, id, { alias, note, pinned }),
              );
              if (!saved) throw Error("设置没有保存");
            }}
            close={stop}
          />
        </View>
      ) : (
        <ActionRow
          label={n.name + " · " + n.total + " 会话"}
          expanded={!folded}
          on={() => {
            remember();
            fold();
          }}
          double={sizes.finger || !id ? undefined : start}
        >
          {icons}
          <T
            flex
            bold
            size={sizes.control}
            color={current ? colors.accentText : colors.foregroundMuted}
          >
            {n.name}
          </T>
          <Totals inline node={n} shown={["待处理", "会话数"]} plain={triage} />
        </ActionRow>
      )}
    </View>
  );
}
