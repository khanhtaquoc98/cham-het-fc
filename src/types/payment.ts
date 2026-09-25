export interface MatchPayment {
  id: string;
  matchDataId: string;
  fieldCost: number;      // tiền sân (VND)
  drinkCost: number;      // tiền nước (VND)
  vehicleCost: number;    // tiền xe (VND)
  vehiclePlayers: string[]; // danh sách tên cầu thủ đi xe
  otherCosts?: Record<string, number>; // chi phí khác từng người (VND): { [playerName]: amount }
  losingTeams: LosingTeam[];
  createdAt: string;
  updatedAt: string;
}

export interface LosingTeam {
  teamName: string;       // HOME, AWAY, EXTRA
  score: number;
  drinkPercent: number;   // 100 (2-team), 70 or 30 (3-team)
  excludedPlayers?: string[]; // Danh sách tên cầu thủ không tính tiền nước
}

export interface PlayerPayment {
  id: string;
  matchPaymentId: string;
  playerName: string;
  playerId: string | null;
  teamName: string;
  fieldAmount: number;    // tiền sân (VND)
  drinkAmount: number;    // tiền nước (VND)
  vehicleAmount: number;  // tiền xe (VND)
  otherAmount: number;    // chi phí khác (VND)
  totalAmount: number;
  isPaid: boolean;
  paidAt: string | null;
  paymentMethod: string; // 'app' | 'payos' | 'other' | 'unpaid' | 'manual'
  createdAt: string;
}

export interface PaymentSummary {
  matchPayment: MatchPayment | null;
  playerPayments: PlayerPayment[];
  totalPlayers: number;
  fieldPerPerson: number;
  isReady: boolean;       // có đủ thông tin để thanh toán không
}
