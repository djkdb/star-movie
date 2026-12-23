import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface SceneErrorBoundaryProps {
  children: ReactNode;
  navigationTargetId: string;
  /** The page is still waiting for a first frame that will now never come. */
  onFailure?: (() => void) | undefined;
}

interface SceneErrorBoundaryState {
  failed: boolean;
}

/** Isolates WebGL failures while leaving the surrounding DOM archive operational. */
export class SceneErrorBoundary extends Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  state: SceneErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('3D scene rendering failed', error, info.componentStack);
    this.props.onFailure?.();
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="scene-error-fallback" role="alert">
        <h2>이 기기에서는 하늘을 그릴 수 없어요</h2>
        <p>기록은 모두 그대로 있어요. 아래 메뉴에서 보고, 적고, 고칠 수 있습니다.</p>
        <div className="scene-error-actions">
          <a className="secondary-action" href={`#${this.props.navigationTargetId}`}>
            글자로 작품 찾기
          </a>
          <button
            className="primary-action"
            onClick={() => this.setState({ failed: false })}
            type="button"
          >
            다시 그려 보기
          </button>
        </div>
      </div>
    );
  }
}
