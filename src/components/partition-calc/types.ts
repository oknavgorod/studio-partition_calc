
export type PanelType = 'facade' | 'leaf' | 'side';
export type SidePanelPosition = 'center' | 'left' | 'right';
export type FramingProfileSide = 'top' | 'bottom' | 'left' | 'right';
export type OpeningDirection = 'left' | 'right';
export type RotationPivot = 'left' | 'center' | 'right';
export type SidePanelInstallation = 'inside' | 'outside';
export type VerticalProfileExtension = 'up' | 'down' | 'symmetric';
export type HorizontalProfileExtension = 'left' | 'right' | 'symmetric';
export type ProfileType = 'wide-u' | 'narrow-u' | 'frame';
export type LegPosition = 'left' | 'center' | 'right' | 'distributed';


export interface FramingProfile {
  enabled: boolean;
  length: number;
  extensionDirection: VerticalProfileExtension | HorizontalProfileExtension;
  profileType: ProfileType;
}

export interface Panel {
  id: string;
  type: PanelType;
  width: number; // in mm
  height: number; // in mm
  creationTime: number;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  rotationPivot: RotationPivot;
  // for side panels
  attachedTo?: string; // facade panel id
  attachmentPosition?: SidePanelPosition;
  installation?: SidePanelInstallation;
  // properties
  framingProfiles: {
    top: FramingProfile;
    bottom: FramingProfile;
    left: FramingProfile;
    right: FramingProfile;
  };
  legs: number;
  legPosition: LegPosition;
  hinges?: number;
  lock?: boolean;
  openingDirection?: OpeningDirection;
}

    
