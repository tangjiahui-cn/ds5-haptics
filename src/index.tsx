import { useEffect, useRef, useState } from "react";
import { call, definePlugin, useQuickAccessVisible } from "@decky/api";
import {
  ButtonItem,
  Field,
  PanelSection,
  PanelSectionRow,
  SliderField,
  ToggleField,
} from "@decky/ui";
import { PLUGIN_VERSION } from "./version";

type UiState = {
  status?: any;
  profiles?: Record<string, any>;
  games?: { appid: string; name: string; installdir?: string }[];
  current?: { appid: string; name: string } | null;
  phase?: "idle" | "waiting" | "switching" | "refreshing";
  wait_seconds?: number;
  wait_total?: number;
  active_key?: string;
  effective?: any;
  desired_volume?: number;
  probe_4ch?: boolean | null;
  ucm?: UcmState;
};

type UcmState = {
  originals?: string[];
  backups?: string[];
  sink_channels?: number | null;
};

type UcmResult = {
  ok?: boolean;
  error?: string;
  superseded?: boolean;
  ucm?: UcmState;
};

const UCM_PROMPT =
  "关闭UCM以启用手柄四声道，只影响PS5手柄（ucm文件随时可恢复）";

const ucmViewFromState = (ucm?: UcmState): "entry" | "config" | null => {
  if (!ucm || !Array.isArray(ucm.originals)) return null;
  return ucm.originals.length > 0 ? "entry" : "config";
};

const shortSink = (name?: string | null) => {
  if (!name) return "-";
  const n = name.toLowerCase();
  if (n.includes("dualsense")) return "手柄";
  if (n.includes("hdmi")) return "HDMI";
  return name;
};

const Content = () => {
  const [ui, setUi] = useState<UiState>({});
  const [volume, setVolume] = useState(150);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [vibeChecked, setVibeChecked] = useState(false);
  const [ucmView, setUcmView] = useState<"loading" | "entry" | "config">("loading");
  const [ucmMessage, setUcmMessage] = useState("");
  const [ucmPending, setUcmPending] = useState(0);
  const volumeRef = useRef(150);
  const editRef = useRef(0);
  const debounce = useRef(0);
  const ucmRequestRef = useRef(0);
  const quickAccessVisible = useQuickAccessVisible();

  const refresh = async () => {
    try {
      const d = await call<[], UiState>("get_ui_state");
      setUi(d || {});
    } catch (e) {
      // 轮询失败忽略
    }
  };

  const loadUcmView = async () => {
    const requestId = ++ucmRequestRef.current;
    try {
      const d = await call<[], UiState>("get_ui_state");
      if (requestId !== ucmRequestRef.current) return;
      setUi(d || {});
      const view = ucmViewFromState(d?.ucm);
      if (view) {
        setUcmView(view);
      } else {
        setUcmMessage("读取 UCM 状态失败");
      }
    } catch (e) {
      console.error("get_ui_state for UCM failed", e);
      if (requestId === ucmRequestRef.current) {
        setUcmMessage("读取 UCM 状态失败");
      }
    }
  };

  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 2000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!quickAccessVisible) {
      setUcmView("loading");
      return;
    }
    setUcmMessage("");
    void loadUcmView();
  }, [quickAccessVisible]);

  const status = ui.status || {};
  const effective = ui.effective || {};
  const phase = ui.phase || "idle";
  const current = ui.current;
  const gameRunning = !!current;
  const applied = !!status.snapshot;
  const vibrationEnabled = !!effective.vibration_enabled;
  const strength = effective.volume ?? 100;
  const desiredVolume = ui.desired_volume ?? strength;

  const hapticStream = (status.streams || []).find(
    (s: any) => s.channels === 4,
  );
  const audioStream = (status.streams || []).find(
    (s: any) => s.channels === 2,
  );
  const sinkConnected = !!status.sink_name;
  const ucmBusy = ucmPending > 0;

  const lockedAll = phase === "waiting" || phase === "refreshing";
  const switching = phase === "switching";
  const strengthEditable =
    !lockedAll && vibrationEnabled && (phase === "idle" || switching);
  const toggleLocked = lockedAll || switching;
  const refreshEnabled =
    !lockedAll && !switching && vibrationEnabled && gameRunning && sinkConnected;

  // 开关显示跟随后端数据（失败回退/自动启用时都能正确重置）
  useEffect(() => {
    setVibeChecked(!!effective.vibration_enabled);
  }, [ui]);

  // 同步显示值（未在拖动时）
  useEffect(() => {
    if (Date.now() - editRef.current > 1500) {
      const v = switching ? desiredVolume : strength;
      volumeRef.current = v;
      setVolume(v);
    }
  }, [strength, desiredVolume, switching]);

  const notify = (label: string, r: any) => {
    if (label !== "启用震动" && label !== "关闭震动") return;
    const ok = r?.ok !== false && !r?.error;
    setMessage(ok ? "切换成功" : "切换失败");
  };

  const wrap = async (label: string, fn: () => Promise<any>) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fn();
      notify(label, r);
    } catch (e: any) {
      console.error(`${label} exception`, e);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const applyVolume = (value: number) => {
    volumeRef.current = value;
    setVolume(value);
    editRef.current = Date.now();
    if (debounce.current) window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => {
      call("set_volume", value).then((r: any) => {
        if (r?.ok === false || r?.error) console.error("set_volume failed", r);
        else if (switching) console.log("set_volume recorded", value);
        refresh();
      });
    }, 350);
  };

  const toggleVibration = (enabled: boolean) => {
    setVibeChecked(enabled);
    return wrap(enabled ? "启用震动" : "关闭震动", async () => {
      const r = await call<[boolean], { ok?: boolean; error?: string }>(
        "set_vibration_enabled",
        enabled,
      );
      if (!r?.ok) setVibeChecked(false); // 失败立即回弹
      return r;
    });
  };

  const togglePerGame = (enabled: boolean) =>
    wrap("按游戏配置文件", () => call("set_per_game_enabled", enabled));

  const refreshVibration = () =>
    wrap("刷新震动", () => call("refresh_vibration"));

  const handleCloseUcm = async () => {
    if (gameRunning) {
      setUcmMessage("退出游戏后切换");
      return;
    }
    const requestId = ++ucmRequestRef.current;
    setUcmPending((n) => n + 1);
    setUcmMessage("正在关闭 UCM…");
    try {
      const r = await call<[], UcmResult>("close_ucm");
      if (requestId !== ucmRequestRef.current) return;
      const view = ucmViewFromState(r?.ucm);
      if (view) setUcmView(view);
      setUcmMessage(r?.ok ? "" : r?.error || "关闭 UCM 失败");
      refresh();
    } catch (e: any) {
      console.error("close_ucm exception", e);
      if (requestId === ucmRequestRef.current) {
        setUcmMessage(`关闭 UCM 失败：${e?.message ?? e}`);
      }
    } finally {
      setUcmPending((n) => Math.max(0, n - 1));
    }
  };

  const handleRestoreUcm = async () => {
    if (gameRunning) {
      setUcmMessage("退出游戏后切换");
      return;
    }
    const requestId = ++ucmRequestRef.current;
    setUcmPending((n) => n + 1);
    setUcmMessage("正在恢复 UCM…");
    try {
      const r = await call<[], UcmResult>("restore_ucm");
      if (requestId !== ucmRequestRef.current) return;
      const view = ucmViewFromState(r?.ucm);
      if (view) setUcmView(view);
      setUcmMessage(r?.ok ? "" : r?.error || "恢复 UCM 失败");
      refresh();
    } catch (e: any) {
      console.error("restore_ucm exception", e);
      if (requestId === ucmRequestRef.current) {
        setUcmMessage(`恢复 UCM 失败：${e?.message ?? e}`);
      }
    } finally {
      setUcmPending((n) => Math.max(0, n - 1));
    }
  };

  const vibrationDesc = (() => {
    if (phase === "waiting")
      return `等待游戏进入游玩（${ui.wait_seconds ?? 0} 秒）`;
    if (phase === "switching") return "切换中…（强度可调，取最后值）";
    if (phase === "refreshing") return "刷新中…";
    if (!gameRunning) return "开启后进游戏自动启用";
    if (vibrationEnabled) return "已启用 · 改强度实时生效";
    return "开启后立即生效";
  })();

  const versionFooter = (
    <div
      style={{
        textAlign: "center",
        padding: "8px 0 12px",
        fontSize: 11,
        color: "#333a42",
        letterSpacing: "0.05em",
      }}
    >
      v{PLUGIN_VERSION}
    </div>
  );

  if (ucmView === "loading") {
    return (
      <>
        <PanelSection>
          <PanelSectionRow>
            <Field label="UCM">正在检查 UCM 状态…</Field>
          </PanelSectionRow>
          {ucmMessage ? (
            <PanelSectionRow>
              <Field label="状态">{ucmMessage}</Field>
            </PanelSectionRow>
          ) : null}
        </PanelSection>
        {versionFooter}
      </>
    );
  }

  if (ucmView === "entry") {
    return (
      <>
        <PanelSection>
          <PanelSectionRow>
            <Field label="UCM 修复">{UCM_PROMPT}</Field>
          </PanelSectionRow>
          <PanelSectionRow>
            <ButtonItem
              layout="below"
              disabled={gameRunning}
              onClick={handleCloseUcm}
            >
              关闭 UCM
            </ButtonItem>
          </PanelSectionRow>
          {gameRunning || ucmMessage ? (
            <PanelSectionRow>
              <Field label="状态">
                {ucmMessage || "游戏运行中，退出游戏后切换"}
              </Field>
            </PanelSectionRow>
          ) : null}
        </PanelSection>
        {versionFooter}
      </>
    );
  }

  return (
    <>
      <PanelSection>
        <PanelSectionRow>
          <Field label="震动强度">
            {applied ? `${strength}%` : `${strength}%（未启用）`}
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="触觉流">
            {hapticStream ? `成功（#${hapticStream.index}）` : "未建立"}
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="输出流">
            {gameRunning
              ? shortSink(audioStream?.sink || status.default_sink)
              : shortSink(status.default_sink)}
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="四声道">
            {hapticStream ? "支持" : ui.probe_4ch === false ? "不支持" : "待检测"}
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field label="配置">
            {gameRunning && ui.active_key !== "global"
              ? current?.name || "全局"
              : "全局"}
          </Field>
        </PanelSectionRow>

        {gameRunning ? (
          <PanelSectionRow>
            <ToggleField
              label="按游戏配置文件"
              description="关闭后改用默认配置文件"
              checked={ui.active_key !== "global"}
              disabled={busy || toggleLocked}
              onChange={togglePerGame}
            />
          </PanelSectionRow>
        ) : null}

        <PanelSectionRow>
          <ToggleField
            label="启用震动"
            description={vibrationDesc}
            checked={vibeChecked}
            disabled={busy || toggleLocked || !sinkConnected}
            onChange={toggleVibration}
          />
        </PanelSectionRow>

        <PanelSectionRow>
          <SliderField
            label={switching ? "震动强度（切换中，取最后值）" : "震动强度"}
            value={volume}
            min={0}
            max={200}
            step={5}
            showValue
            disabled={busy || !strengthEditable}
            onChange={applyVolume}
          />
        </PanelSectionRow>

        {[100, 130, 150].map((v) => (
          <PanelSectionRow key={v}>
            <ButtonItem
              layout="below"
              disabled={busy || !strengthEditable}
              onClick={() => applyVolume(v)}
            >
              {v === 100 ? "默认 100" : v === 130 ? "推荐 130" : "真实 150"}
            </ButtonItem>
          </PanelSectionRow>
        ))}
      </PanelSection>

      <PanelSection title="高级">
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            disabled={busy || !refreshEnabled}
            onClick={refreshVibration}
          >
            刷新震动
          </ButtonItem>
        </PanelSectionRow>
        {message ? (
          <PanelSectionRow>
            <Field label="状态">{message}</Field>
          </PanelSectionRow>
        ) : null}
      </PanelSection>

      <PanelSection>
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            disabled={gameRunning || ucmBusy}
            onClick={handleRestoreUcm}
          >
            恢复 UCM
          </ButtonItem>
        </PanelSectionRow>
        {gameRunning ? (
          <PanelSectionRow>
            <Field label="状态">游戏运行中，退出游戏后切换</Field>
          </PanelSectionRow>
        ) : null}
        {ucmMessage ? (
          <PanelSectionRow>
            <Field label="UCM 状态">{ucmMessage}</Field>
          </PanelSectionRow>
        ) : null}
      </PanelSection>

      {versionFooter}
    </>
  );
};

export default definePlugin(() => ({
  name: "DS5-Haptics",
  title: <div>DS5-Haptics</div>,
  content: <Content />,
  icon: <div>🎮</div>,
}));
