
export type PanelType = 'facade' | 'leaf' | 'side';
export type SidePanelPosition = 'center' | 'left' | 'right';

export interface Panel {
  id: string;
  type: PanelType;
  width: number; // in meters
  height: number; // in meters
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  // for side panels
  attachedTo?: string; // facade panel id
  attachmentPosition?: SidePanelPosition;
  // properties
  framingProfiles: {
    top: boolean;
    bottom: boolean;
    left: boolean;
    right: boolean;
  };
  hinges?: boolean;
  lock?: boolean;
}
