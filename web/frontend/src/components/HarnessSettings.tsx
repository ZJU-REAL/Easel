import { ui } from '../lib/locale.ts';
import { useEffect, useRef, useState } from 'react';
import { fetchHarnessModels, fetchHarnessSettings, saveHarnessSettings } from '../lib/api';
import type { HarnessModel, HarnessSettingsResponse } from '../lib/api';
import SettingsSelect from './SettingsSelect';
import CodexConnection from './CodexConnection';

export default function HarnessSettings({ onChange, onSelect, previewRequest, onPreviewHandled }: {
  onChange: (runtime: string) => void;
  onSelect: (runtime: string) => void;
  previewRequest?: { runtime: string };
  onPreviewHandled?: () => void;
}) {
  const [settings, setSettings] = useState<HarnessSettingsResponse | null>(null);
  const [runtime, setRuntime] = useState('api');
  const [model, setModel] = useState('');
  const [sandbox, setSandbox] = useState('workspace-write');
  const [autoApprove, setAutoApprove] = useState(false);
  const [effort, setEffort] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [catalogs, setCatalogs] = useState<Record<string, HarnessModel[]>>({});
  const [modelLoading, setModelLoading] = useState(false);
  const [modelNote, setModelNote] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const modelRequest = useRef(0);
  const handledPreview = useRef<{ runtime: string } | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    setSettingsLoading(true);
    setNote('');
    fetchHarnessSettings().then((value) => {
      if (!alive) return;
      setSettings(value);
      setRuntime(value.runtime);
      setModel(value.models[value.runtime] || '');
      setSandbox(value.sandbox);
      setAutoApprove(value.codex_auto_approve ?? false);
      setEffort(value.codex_effort || '');
      onChange(value.runtime);
      onSelect(value.runtime);
    }).catch((error) => {
      if (alive) setNote(ui("读取失败：{0}", error instanceof Error ? error.message : String(error)));
    }).finally(() => {
      if (alive) setSettingsLoading(false);
    });
    return () => { alive = false; modelRequest.current += 1; };
  }, [onChange, onSelect, refresh]);

  // A detected local CLI opens a preview here; saving remains the only mutation.
  useEffect(() => {
    if (!previewRequest || previewRequest === handledPreview.current || settingsLoading || !settings || busy) return;
    handledPreview.current = previewRequest;
    onPreviewHandled?.();
    if (settings.locked) {
      setNote(ui("启动环境已固定底座，无法切换执行引擎。"));
      return;
    }
    const agent = settings.agents.find((item) => item.id === previewRequest.runtime);
    if (!agent) return;
    setRuntime(agent.id);
    setModel(settings.models[agent.id] || '');
    setEffort(settings.codex_effort || '');
    modelRequest.current += 1;
    setModelLoading(false);
    setModelNote('');
    setNote('');
    onSelect(agent.id);
  }, [previewRequest, settingsLoading, settings, busy, onSelect, onPreviewHandled]);

  const selected = settings?.agents.find((agent) => agent.id === runtime);
  const nativeModels = catalogs[runtime] || [];
  const pullModels = async () => {
    const requested = runtime;
    const sequence = ++modelRequest.current;
    setModelLoading(true);
    setModelNote('');
    try {
      const result = await fetchHarnessModels(requested);
      if (modelRequest.current !== sequence) return;
      setCatalogs((previous) => ({ ...previous, [requested]: result.models }));
      if (!result.models.length) setModelNote(ui("原生 CLI 没有返回模型，可使用默认模型或手动填写。"));
    } catch (error) {
      if (modelRequest.current === sequence) {
        setModelNote(ui("读取失败：{0}", error instanceof Error ? error.message : String(error)));
      }
    } finally {
      if (modelRequest.current === sequence) setModelLoading(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setNote('');
    try {
      const value = await saveHarnessSettings(runtime, model, sandbox, runtime === 'codex' ? autoApprove : undefined,
        runtime === 'codex' ? effort : undefined);
      setSettings(value);
      onChange(value.runtime);
      setNote(ui("已保存，请新建对话；旧对话仍保留在原底座，不迁移历史。"));
    } catch (error) {
      setNote(ui("保存失败：{0}", error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="st-panel active harness-settings" aria-label={ui("Agent 底座设置")}>
      <div className="panel-top">
        <strong>{ui("Agent 底座")}</strong>
        <span className="desc">{ui("选择仅聊天，或使用 Agent 执行工具")}</span>
        <span className="spacer" />
        <button className="btn btn-sm" disabled={!settings || settingsLoading || busy || settings.locked || !selected?.installed}
          onClick={() => void save()}>{busy ? ui("保存中…") : ui("保存底座")}</button>
        <button className="btn btn-sm" disabled={settingsLoading || busy}
          onClick={() => setRefresh((previous) => previous + 1)}>{settingsLoading ? ui("读取中…") : ui("重新读取")}</button>
      </div>
      <div className="settings-field">
        <span className="settings-field-label">{ui("执行引擎")}</span>
        <div className="settings-field-body">
          <div className="settings-engine-control">
            <SettingsSelect label={ui("执行引擎")} value={runtime} disabled={!settings || settingsLoading || busy || settings.locked}
              options={(settings?.agents || [{ id: 'api', label: ui("仅聊天模式"), installed: true }])
                .map((agent) => ({
                value: agent.id,
                label: `${ui(agent.label)}${agent.installed ? '' : ui("（未安装 / 未配置）")}`,
              }))}
              onChange={(value) => {
                setRuntime(value);
                setModel(settings?.models[value] || '');
                setEffort(settings?.codex_effort || '');
                modelRequest.current += 1;
                setModelLoading(false);
                setModelNote('');
                setNote('');
                onSelect(value);
              }} />
            <span className="settings-help">
              <button type="button" className="settings-help-trigger" aria-label={ui("仅聊天模式说明")}
                aria-describedby="chat-only-help">ⓘ</button>
              <span id="chat-only-help" className="settings-help-tooltip" role="tooltip">
                {ui("仅聊天模式直接调用模型 API，适合问答、写作和内容分析，不启动 Agent，\n                不能操作本机文件、运行命令、使用浏览器或执行技能。请在下方配置模型、API 地址和 Key；\n                需要工具时可切换到 OpenClaw、OpenCode、Codex、Hermes 或其它 Agent。切换后请新建对话，旧历史保留。")}
              </span>
            </span>
          </div>
          <p className="desc">{runtime === 'api' ? ui("模型 API 直连 · 无需安装 Agent，模型在下方配置")
            : runtime === 'openclaw' ? ui("OpenClaw 的模型、API 地址和 Key 在下方配置，保存后同步到 gateway")
            : ui("{0} · 连接由适配器管理，无需另选连接方式", selected?.protocol || '')}</p>
          <p className="desc">{ui("安装时可选择 OpenClaw，也可先跳过，进入这里选择已安装的其它引擎。选择引擎可查看对应配置，只有「保存底座」才切换；认证沿用各引擎自身配置。")}</p>
          {runtime === 'hermes' && <p className="desc">{ui("Hermes 使用独立的 easel profile；请按安装提示创建并配置它。Easel 不复制默认 profile 的配置或凭证。")}</p>}
          {selected && !selected.installed && (
            <p className="desc" role="status">{ui("未检测到")} {ui(selected.label)}{ui("。请确认 CLI 已安装在运行 Web 的服务器账户下，并检查启动 PATH；\n              安装或调整路径后重启 Web。原有配置未删除，安装前不能保存为执行引擎。")}</p>
          )}
          {runtime !== settings?.runtime && <p className="desc">{ui("当前为配置预览；请先「保存底座」，再保存下方 API 配置。旧对话不迁移。")}</p>}
        </div>
      </div>
      {runtime !== 'openclaw' && runtime !== 'api' && (
        <>
          <div className="settings-field">
            <label className="settings-field-label" htmlFor="harness-model">{ui("模型覆盖")}</label>
            <div className="settings-field-body">
              {(runtime === 'codex' || runtime === 'opencode' || runtime === 'hermes') && (
                <div className="settings-native-models">
                  <SettingsSelect label={ui("原生模型")} value={model} disabled={busy || settings?.locked}
                    options={[
                      { value: '', label: ui("使用原生默认模型") },
                      ...nativeModels.map((item) => ({ value: item.id,
                        label: `${item.label}${item.default ? ui("（原生默认）") : ''}` })),
                      ...(model && !nativeModels.some((item) => item.id === model)
                        ? [{ value: model, label: ui("{0}（当前 / 自定义）", model) }] : []),
                    ]} onChange={(value) => { setModel(value); setEffort(''); }} />
                  <button className="btn btn-sm" disabled={modelLoading || busy || !selected?.installed}
                    onClick={() => void pullModels()}>{modelLoading ? ui("读取中…") : ui("拉取模型")}</button>
                </div>
              )}
              <input id="harness-model" className="mock" value={model} disabled={busy || settings?.locked} maxLength={240}
              onChange={(event) => { setModel(event.target.value); setEffort(''); }}
              placeholder={runtime === 'codex' ? ui("留空使用 Codex 原生配置")
                : runtime === 'hermes' ? ui("留空使用 Hermes 原生配置") : ui("provider/model；留空使用原生配置")} />
              <p className="desc">{ui("可从原生 CLI 列表选择，也可手动填写；留空沿用原生默认模型，不修改其它底座的供应商配置。\n                模型是否可用仍取决于当前账号、供应商和原生 CLI 支持。")}</p>
              {modelNote && <p className="desc" role="status">{modelNote}</p>}
            </div>
          </div>
          {runtime === 'codex' && (
            <>
            <div className="settings-field">
              <span className="settings-field-label">{ui("推理强度")}</span>
              <div className="settings-field-body">
                <SettingsSelect label={ui("Codex 推理强度")} value={effort} disabled={busy || settings?.locked}
                  options={[
                    { value: '', label: ui("使用原生默认强度") },
                    ...((nativeModels.find(item => model ? item.id === model : item.default)?.efforts || [])
                      .map(value => ({ value, label: value }))),
                    ...(effort && !(nativeModels.find(item => model ? item.id === model : item.default)?.efforts || []).includes(effort)
                      ? [{ value: effort, label: ui("{0}（已保存，请拉取模型核对）", effort) }] : []),
                  ]} onChange={setEffort} />
                <p className="desc">{ui("拉取模型后显示该模型支持的强度；更换模型时恢复默认，避免沿用不兼容的选项。")}</p>
              </div>
            </div>
            <CodexConnection model={model} effort={effort} disabled={!selected?.installed || settingsLoading} />
            <div className="settings-field">
              <span className="settings-field-label">{ui("Codex 沙箱")}</span>
              <div className="settings-field-body">
                <SettingsSelect label={ui("Codex 沙箱")} value={sandbox} disabled={busy || settings?.locked}
                  options={[
                    { value: 'workspace-write', label: ui("项目工作区写入") },
                    { value: 'read-only', label: ui("只读") },
                  ]}
                  onChange={setSandbox} />
                <p className="desc">{ui("保留所选沙箱边界，不授予系统完全访问权限。")}</p>
              </div>
            </div>
            <div className="settings-field">
              <label className="settings-field-label" htmlFor="codex-auto-approve">{ui("永久通过授权")}</label>
              <div className="settings-field-body">
                <button id="codex-auto-approve" type="button" role="switch"
                  aria-checked={autoApprove} aria-label={ui("永久通过授权")}
                  aria-describedby="codex-auto-approve-help" className="settings-permission-switch"
                  disabled={busy || settingsLoading || !settings || settings.locked}
                  onClick={() => setAutoApprove((previous) => !previous)}>
                  <span className="settings-permission-switch__thumb" />
                </button>
                <p id="codex-auto-approve-help" className="desc">{ui("保存后持续生效，仅影响 Easel 的 Codex：\n                  自动批准普通文件读取、搜索、Git 查看/拉取，以及项目工作区内的文件修改授权。\n                  sudo、删除、系统修改、执行脚本及无法判断安全性的操作仍需确认；不是无限权限，可随时关闭。")}</p>
              </div>
            </div>
            </>
          )}
          <p className="desc">{ui("认证由原生 CLI 管理，Easel 不迁移密钥。未自动批准的额外权限需在对话中确认；\n            OpenCode / 通用 ACP 使用其原生权限策略，不是 Codex 沙箱。")}</p>
          {!selected?.installed && <p className="desc"><code>{selected?.install_hint}</code></p>}
          {runtime === 'hermes' && <p className="desc">{ui("Easel 固定使用 Hermes 的独立 easel profile；认证仍由 Hermes 管理。请先创建并配置该 profile，再把 Easel 技能同步到它的 HERMES_HOME。")}</p>}
          <p className="desc">{runtime === 'codex'
            ? ui("登录后可点击「测试连接」确认模型可用，再保存底座并新建对话。")
            : ui("“已安装”仅表示找到 CLI，不代表模型已登录；保存后请发送消息验证。")}</p>
        </>
      )}
      {settings?.locked && <p className="desc">{ui("启动环境 EASEL_AGENT_RUNTIME 已固定底座，请修改启动环境后重启。")}</p>}
      {note && <div className={`save-note${note.includes(ui("失败")) ? ' err' : ''}`} role="status">{note}</div>}
    </section>
  );
}
