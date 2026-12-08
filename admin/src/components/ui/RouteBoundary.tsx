import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Button } from './Button';
import { StateDisplay } from './StateDisplay';

interface RouteBoundaryProps {
  children: ReactNode;
}

interface RouteBoundaryState {
  failed: boolean;
}

// A page that throws while rendering shows the unavailable state for its own route. The rest of the shell
// keeps working, and the boundary is keyed by route so moving to another page clears it.
export class RouteBoundary extends Component<RouteBoundaryProps, RouteBoundaryState> {
  state: RouteBoundaryState = { failed: false };

  static getDerivedStateFromError(): RouteBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Admin desk page failed to render', error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <StateDisplay
          state="unavailable"
          title="This page could not be shown"
          detail="The page received data it could not render. Other sections still work."
          action={<Button variant="ghost" size="small" onClick={() => this.setState({ failed: false })}>Try again</Button>}
        />
      );
    }
    return this.props.children;
  }
}
