export interface WalkProfile {
  id: string;
  bio: string | null;
  paces: string[];
  times: string[];
  purposes: string[];
  areaLabel: string;
  countryCode: string | null;
  status: 'active' | 'paused' | 'suspended';
  statusReason: string | null;
  birthDate: string;
  ageBand: string;
}

export interface Walker {
  walkerId: string;
  firstName: string;
  ageBand: string;
  bio: string | null;
  paces: string[];
  times: string[];
  purposes: string[];
  areaLabel: string;
  distance: string;
  invite: { state: 'none' | 'invited' | 'invited_you' | 'connected'; id: string | null };
}

export interface WalkInvite {
  id: string;
  direction: 'incoming' | 'outgoing';
  status: 'pending' | 'accepted';
  message: string | null;
  createdAt: string;
  walker: {
    walkerId: string | null;
    firstName: string;
    ageBand: string | null;
    areaLabel: string | null;
  };
  conversationId?: string | null;
}

export interface WalkInvites {
  incoming: WalkInvite[];
  outgoing: WalkInvite[];
  connections: WalkInvite[];
}
