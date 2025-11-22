
export type PanelType = 'facade' | 'leaf' | 'side';
export type SidePanelPosition = 'center' | 'left' | 'right';
export type FramingProfileSide = 'top' | 'bottom' | 'left' | 'right';

export interface FramingProfile {
  enabled: boolean;
  length: number;
}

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
    top: FramingProfile;
    bottom: FramingProfile;
    left: FramingProfile;
    right: FramingProfile;
  };
  hinges?: boolean;
  lock?: boolean;
}

    