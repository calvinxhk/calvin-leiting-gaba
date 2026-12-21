import React from "react";
import { View } from "react-native";
import { ActionRow } from "./action-row";
import { Totals } from "./entry";
import { Icon } from "./icons";
import type { Config } from "./model";
import type { SidebarLine } from "./sidebar";
import { T, useColors, useSizes } from "./ui";

// The head of a host's section when the sidebar leads with hosts. It reads as
// a divider: a rule above, the machine's name in small caps weight, and the
// same totals a project row carries.
export function HostSection({
  line,
  config,
  current,
  saving,
  save,
  toggle,
}: {
  line: SidebarLine;
  config: Config;
  current: boolean;
  saving: boolean;
  save: (config: Config) => Promise<boolean>;
  toggle?: (key: string) => void;
}) {
  const colors = useColors();
  const sizes = useSizes();
  const { n, folded, index } = line;
  const fold = () => {
    if (toggle) return toggle(n.key);
    if (!saving)
      void save({ ...config, fold: { ...config.fold, [n.key]: !folded } });
  };
  return (
    <View
      style={{
        marginTop: index ? sizes.gap + 4 : 0,
        paddingTop: index ? 4 : 0,
        borderTopWidth: index ? 1 : 0,
        borderColor: colors.border,
      }}
    >
      <ActionRow
        label={n.name + " · " + n.total + " 会话"}
        expanded={!folded}
        on={fold}
      >
        <Icon name={folded ? "right" : "down"} color={colors.foregroundMuted} />
        <Icon
          name="host"
          role="symbol"
          color={current ? colors.accentText : colors.foregroundMuted}
        />
        <T
          flex
          bold
          size={sizes.control}
          color={current ? colors.accentText : colors.foregroundMuted}
        >
          {n.name}
        </T>
        <Totals inline node={n} shown={["待处理", "会话数"]} plain={!!toggle} />
      </ActionRow>
    </View>
  );
}
