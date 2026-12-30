import { ui } from '../lib/locale.ts';
import { useEffect, useState } from 'react';
import { fetchPublishingPolicy } from '../lib/api';
import type { PublishingPolicy } from '../lib/api';
import AutomatedPublishPage from './PublishPage';
import ManualPublishPage from './ManualPublishPage';

export default function PublishingPage({ persona }: { persona: string }) {
  const [policy, setPolicy] = useState<PublishingPolicy | null>(null);
  const [mode, setMode] = useState<PublishingPolicy['mode']>('automated');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    fetchPublishingPolicy().then((value) => {
      if (active) {
        setPolicy(value);
        setMode(value.mode === 'automated' && value.automaticSubmission ? 'automated' : 'manual');
      }
    })
      .catch(() => { if (active) setError(ui("无法读取发布方式，请重试。")); });
    return () => { active = false; };
  }, [retry]);
  if (error) return <div className="panel" role="alert">{error}
    <button className="btn btn-sm" onClick={() => setRetry((value) => value + 1)}>{ui("重新读取")}</button>
  </div>;
  if (!policy) return <div className="dash-empty">{ui("正在读取发布方式…")}</div>;
  const automaticAllowed = policy.mode === 'automated' && policy.automaticSubmission;
  const manual = mode === 'manual' || !automaticAllowed;
  return <div className="publishing-workspace">
    <div className="publishing-mode-bar">
      <div className="subnav-tabs" role="group" aria-label={ui("发布方式")}>
        <button type="button" className={`subnav-tab ${!manual ? 'active' : ''}`}
          aria-pressed={!manual} disabled={!automaticAllowed} onClick={() => setMode('automated')}>
          {ui("自动发布")}
        </button>
        <button type="button" className={`subnav-tab ${manual ? 'active' : ''}`}
          aria-pressed={manual} onClick={() => setMode('manual')}>
          {ui("人工审核发布")}
        </button>
      </div>
      <span className="pv-hint">{!automaticAllowed
        ? ui("管理员已禁用自动发布，当前仅提供人工审核路径。")
        : manual ? ui("审核后复制或导出，前往官方页面亲自提交；切换不更改全局自动发布权限。")
          : ui("保留原有账号检查、预检、确认及自动提交流程。")}</span>
    </div>
    <div className="publishing-mode-content">
      {manual ? <ManualPublishPage persona={persona} /> : <AutomatedPublishPage persona={persona} />}
    </div>
  </div>;
}
