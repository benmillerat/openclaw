import { createMemo, For, Show } from "solid-js";
import { elementRef } from "../../../lib/reactive/element-ref.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { panelLauncherSections, type PanelLauncherOption } from "../chat-pane-embedded-panels.ts";
import { PanelIcon } from "./chat-panel-icon.tsx";
import type {
  SidebarPanelDefinition,
  RegionProps,
  SidebarRegionCallbacks,
} from "./chat-sidebar-region-types.ts";
import "./chat-panel-launcher-mobile.css";

export type MobilePanelLauncherProps = {
  definitions: readonly SidebarPanelDefinition[];
  onScrollPortRef?: RegionProps["onScrollPortRef"];
  /** The host owns native create/select behavior and returning from the launcher. */
  onOpen: SidebarRegionCallbacks["openSlot"];
};

function LauncherOption(props: { definition: PanelLauncherOption }) {
  return (
    <button
      type="button"
      class="chat-panel-launcher-mobile__option"
      disabled={!props.definition.available}
      aria-description={props.definition.unavailableReason}
      onClick={() => props.definition.open()}
    >
      <span class="chat-panel-launcher-mobile__icon" aria-hidden="true">
        <PanelIcon icon={props.definition.icon} iconSvg={props.definition.iconSvg} size={20} />
      </span>
      <span class="chat-panel-launcher-mobile__label">{props.definition.label}</span>
    </button>
  );
}

/** Same controlled content for empty Panels and +; no tabs or resource state live here. */
export function MobilePanelLauncher(props: MobilePanelLauncherProps) {
  const sections = createMemo(() =>
    panelLauncherSections(props.definitions, "mobile", props.onOpen),
  );
  return (
    <div class="chat-panel-launcher-mobile" ref={[elementRef(props.onScrollPortRef)]}>
      <Show when={sections().quick.length > 0}>
        <section aria-label={t("chat.sidePanel.quickAccess")}>
          <h3>{t("chat.sidePanel.quickAccess")}</h3>
          <div class="chat-panel-launcher-mobile__quick">
            <For each={sections().quick} keyed={(definition) => definition.slot}>
              {(definition) => <LauncherOption definition={definition()} />}
            </For>
          </div>
          <Show when={sections().quick.find((option) => !option.available)?.unavailableReason}>
            {(message) => <p>{message()}</p>}
          </Show>
        </section>
      </Show>
      <Show when={sections().explore.length > 0}>
        <section aria-label={t("chat.sidePanel.explorePanels")}>
          <h3>{t("chat.sidePanel.explorePanels")}</h3>
          <div class="chat-panel-launcher-mobile__explore">
            <For each={sections().explore} keyed={(definition) => definition.slot}>
              {(definition) => <LauncherOption definition={definition()} />}
            </For>
          </div>
        </section>
      </Show>
    </div>
  );
}
