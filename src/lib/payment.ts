import { supabase } from '@/lib/supabase';
import { MatchPayment, PlayerPayment, LosingTeam, PaymentSummary } from '@/types/payment';
import { getMatchData } from '@/lib/storage';
import { getPlayers } from '@/lib/players';

// ==========================================
// MATCH PAYMENT CRUD
// ==========================================

export async function getOrCreateMatchPayment(matchDataId: string): Promise<MatchPayment> {
  // Try to find existing
  const { data } = await supabase
    .from('match_payments')
    .select('*')
    .eq('match_data_id', matchDataId)
    .single();

  if (data) {
    return mapRow(data);
  }

  // Create new
  const { data: created, error } = await supabase
    .from('match_payments')
    .insert({ match_data_id: matchDataId })
    .select()
    .single();

  if (error || !created) {
    throw new Error('Failed to create match payment: ' + error?.message);
  }

  return mapRow(created);
}

export async function getMatchPaymentByMatchId(matchDataId: string): Promise<MatchPayment | null> {
  const { data } = await supabase
    .from('match_payments')
    .select('*')
    .eq('match_data_id', matchDataId)
    .single();

  return data ? mapRow(data) : null;
}

export async function updateMatchPayment(
  id: string,
  updates: { fieldCost?: number; drinkCost?: number; losingTeams?: LosingTeam[]; vehicleCost?: number; vehiclePlayers?: string[]; otherCosts?: Record<string, number> }
): Promise<MatchPayment | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row: Record<string, any> = { updated_at: new Date().toISOString() };
  if (updates.fieldCost !== undefined) row.field_cost = updates.fieldCost;
  if (updates.drinkCost !== undefined) row.drink_cost = updates.drinkCost;
  if (updates.losingTeams !== undefined) row.losing_teams = updates.losingTeams;
  if (updates.vehicleCost !== undefined) row.vehicle_cost = updates.vehicleCost;
  if (updates.vehiclePlayers !== undefined) row.vehicle_players = updates.vehiclePlayers;
  if (updates.otherCosts !== undefined) row.other_costs = updates.otherCosts;

  let { data, error } = await supabase
    .from('match_payments')
    .update(row)
    .eq('id', id)
    .select()
    .single();

  if (error && error.message?.includes('other_costs')) {
    delete row.other_costs;
    const retry = await supabase
      .from('match_payments')
      .update(row)
      .eq('id', id)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) return null;
  return mapRow(data);
}

// ==========================================
// PLAYER PAYMENTS
// ==========================================

export async function getPlayerPayments(matchPaymentId: string): Promise<PlayerPayment[]> {
  const { data } = await supabase
    .from('player_payments')
    .select('*')
    .eq('match_payment_id', matchPaymentId)
    .order('team_name', { ascending: true });

  return (data || []).map(mapPlayerRow);
}

export async function markPlayerPaid(
  paymentId: string,
  method: string = 'manual' // 'app' | 'payos' | 'other' | 'manual'
): Promise<boolean> {
  const { data: pp } = await supabase.from('player_payments').select('*').eq('id', paymentId).single();
  if (!pp) return false;

  const normalizedMethod = method.toLowerCase();

  if (normalizedMethod === 'app') {
    if (pp.player_id) {
      // Find linked user account
      const { data: acc } = await supabase.from('accounts').select('id, balance').eq('player_id', pp.player_id).single();
      if (acc && acc.balance >= pp.total_amount) {
        // Auto deduct
        await supabase.from('accounts').update({ balance: acc.balance - pp.total_amount }).eq('id', acc.id);
        // Log transaction
        await supabase.from('transactions').insert({
          account_id: acc.id,
          amount: -pp.total_amount, // negative
          type: 'payment',
          status: 'success',
          payment_source: 'app',
          note: `ChamHetFC (${pp.total_amount} ⚽)`,
          match_payment_id: pp.match_payment_id
        });
      } else {
        // Insufficient balance, can't pay by App
        throw new Error('Số dư của User không đủ hoặc chưa liên kết Player!');
      }
    } else {
      throw new Error('Player chưa được liên kết với User nào!');
    }
  }

  const { error } = await supabase
    .from('player_payments')
    .update({
      is_paid: true,
      paid_at: new Date().toISOString(),
      payment_method: normalizedMethod,
    })
    .eq('id', paymentId);

  return !error;
}

export async function markPlayerUnpaid(paymentId: string): Promise<boolean> {
  const { error } = await supabase
    .from('player_payments')
    .update({
      is_paid: false,
      paid_at: null,
      payment_method: 'unpaid',
    })
    .eq('id', paymentId);

  return !error;
}

// ==========================================
// CALCULATE & GENERATE & AUTO-CHECKOUT
// ==========================================

export async function autoCheckoutAllApp(matchDataId: string): Promise<{ successCount: number, skipCount: number }> {
  const mp = await getMatchPaymentByMatchId(matchDataId);
  if (!mp) return { successCount: 0, skipCount: 0 };

  const payments = await getPlayerPayments(mp.id);
  const unpaidPayments = payments.filter(p => !p.isPaid);
  
  let successCount = 0;
  let skipCount = 0;

  for (const pp of unpaidPayments) {
    try {
      const ok = await markPlayerPaid(pp.id, 'app');
      if (ok) successCount++;
      else skipCount++;
    } catch {
      skipCount++;
    }
  }

  return { successCount, skipCount };
}

export async function resetPaymentsForMatch(matchDataId: string): Promise<boolean> {
  const mp = await getMatchPaymentByMatchId(matchDataId);
  if (!mp) return false;

  await updateMatchPayment(mp.id, { fieldCost: 0, drinkCost: 0, losingTeams: [], vehicleCost: 0, vehiclePlayers: [], otherCosts: {} });
  
  await supabase
    .from('player_payments')
    .delete()
    .eq('match_payment_id', mp.id);

  return true;
}

/**
 * Tính toán tiền thanh toán cho từng cầu thủ và lưu vào DB.
 * Chỉ gọi khi đã có đủ thông tin (fieldCost, losingTeams).
 */
export async function calculateAndSavePlayerPayments(
  matchPaymentId: string,
  overrideOtherCosts?: Record<string, number>,
  customPlayers?: Array<{
    playerName: string;
    teamName?: string;
    fieldAmount: number;
    drinkAmount: number;
    vehicleAmount: number;
    otherAmount: number;
    totalAmount: number;
  }>
): Promise<PlayerPayment[]> {
  const { data: mp } = await supabase
    .from('match_payments')
    .select('*')
    .eq('id', matchPaymentId)
    .single();

  if (!mp) return [];

  const matchPayment = mapRow(mp);
  const matchData = await getMatchData();
  if (!matchData || !matchData.teams || matchData.teams.length === 0) return [];

  const allPlayers = await getPlayers();

  // If customPlayers is provided (from the new all-in-one table modal)
  if (customPlayers && customPlayers.length > 0) {
    const existingPayments = await getPlayerPayments(matchPaymentId);
    const existingMap = new Map(existingPayments.map(p => [p.playerName, p]));

    // Xóa player_payments cũ
    await supabase
      .from('player_payments')
      .delete()
      .eq('match_payment_id', matchPaymentId);

    const rows: Array<{
      match_payment_id: string;
      player_name: string;
      player_id: string | null;
      team_name: string;
      field_amount: number;
      drink_amount: number;
      vehicle_amount: number;
      other_amount: number;
      total_amount: number;
      is_paid: boolean;
      paid_at: string | null;
      payment_method: string;
    }> = [];

    for (const cp of customPlayers) {
      let teamName = cp.teamName || matchData.teams[0]?.name || 'HOME';
      let foundPlayer = null;
      for (const t of matchData.teams) {
        const p = t.players.find(tp => tp.name === cp.playerName);
        if (p) {
          teamName = t.name;
          foundPlayer = p;
          break;
        }
      }
      const matched = findRegisteredPlayer(cp.playerName, foundPlayer?.telegramHandle, allPlayers);
      const existing = existingMap.get(cp.playerName);

      const isZero = cp.totalAmount === 0;
      const isPaid = isZero ? true : (existing?.isPaid || false);
      const paymentMethod = isZero ? 'free' : (existing?.paymentMethod || 'unpaid');
      const paidAt = isZero ? null : (existing?.paidAt || null);

      rows.push({
        match_payment_id: matchPaymentId,
        player_name: cp.playerName,
        player_id: matched?.id || null,
        team_name: teamName,
        field_amount: cp.fieldAmount,
        drink_amount: cp.drinkAmount,
        vehicle_amount: cp.vehicleAmount,
        other_amount: cp.otherAmount,
        total_amount: cp.totalAmount,
        is_paid: isPaid,
        paid_at: paidAt,
        payment_method: paymentMethod,
      });
    }

    if (rows.length > 0) {
      const { error: insErr } = await supabase.from('player_payments').insert(rows);
      if (insErr && insErr.message?.includes('other_amount')) {
        const rowsWithoutOther = rows.map(({ other_amount, ...rest }) => rest);
        await supabase.from('player_payments').insert(rowsWithoutOther);
      }
    }

    return getPlayerPayments(matchPaymentId);
  }

  if (matchData.teams.length === 1) {
    const team = matchData.teams[0];
    const teamNameUpper = team.name.toUpperCase();
    
    // Find losing team info for exclusion
    const losingInfo = matchPayment.losingTeams.find(lt => lt.teamName.toUpperCase() === teamNameUpper);
    const excludedPlayers = losingInfo?.excludedPlayers || [];
    
    const totalCount = team.players.length;
    const payingPlayers = team.players.filter(p => !excludedPlayers.includes(p.name));
    const payingCount = payingPlayers.length;
    
    const fieldPerPerson = payingCount > 0 ? Math.ceil(matchPayment.fieldCost / payingCount) : 0;
    const drinkPerPerson = payingCount > 0 ? Math.ceil(matchPayment.drinkCost / payingCount) : 0;
    
    // Xóa player_payments cũ
    await supabase
      .from('player_payments')
      .delete()
      .eq('match_payment_id', matchPaymentId);
      
    const rows: Array<{
      match_payment_id: string;
      player_name: string;
      player_id: string | null;
      team_name: string;
      field_amount: number;
      drink_amount: number;
      vehicle_amount: number;
      other_amount: number;
      total_amount: number;
      is_paid?: boolean;
      payment_method?: string;
    }> = [];
    
    for (const player of team.players) {
      const matched = findRegisteredPlayer(player.name, player.telegramHandle, allPlayers);
      const isExcluded = excludedPlayers.includes(player.name);
      const hasVehicle = (matchPayment.vehiclePlayers || []).includes(player.name);
      const otherAmount = (overrideOtherCosts && overrideOtherCosts[player.name] !== undefined)
        ? (overrideOtherCosts[player.name] || 0)
        : ((matchPayment.otherCosts && matchPayment.otherCosts[player.name]) || 0);
      
      const fieldAmount = isExcluded ? 0 : fieldPerPerson; // Người bị bỏ chọn không phải chia tiền sân
      const drinkAmount = isExcluded ? 0 : drinkPerPerson; // Người bị bỏ chọn không phải chia tiền nước
      const vehicleAmount = hasVehicle ? (matchPayment.vehicleCost || 0) : 0;
      const totalAmount = fieldAmount + drinkAmount + vehicleAmount + otherAmount;
      
      rows.push({
        match_payment_id: matchPaymentId,
        player_name: player.name,
        player_id: matched?.id || null,
        team_name: team.name,
        field_amount: fieldAmount,
        drink_amount: drinkAmount,
        vehicle_amount: vehicleAmount,
        other_amount: otherAmount,
        total_amount: totalAmount,
        is_paid: totalAmount === 0,
        payment_method: totalAmount === 0 ? 'free' : 'unpaid',
      });
    }
    
    if (rows.length > 0) {
      const { error: insErr } = await supabase.from('player_payments').insert(rows);
      if (insErr && insErr.message?.includes('other_amount')) {
        const rowsWithoutOther = rows.map(({ other_amount, ...rest }) => rest);
        await supabase.from('player_payments').insert(rowsWithoutOther);
      }
    }
    
    return getPlayerPayments(matchPaymentId);
  }
  const totalPlayers = matchData.teams.reduce((s, t) => s + t.players.length, 0);
  if (totalPlayers === 0) return [];

  // Tiền sân mỗi người
  const fieldPerPerson = Math.ceil(matchPayment.fieldCost / totalPlayers);

  // Build losing teams map: teamName -> LosingTeam
  const losingMap = new Map<string, LosingTeam>();
  for (const lt of matchPayment.losingTeams) {
    losingMap.set(lt.teamName.toUpperCase(), lt);
  }

  // Xóa player_payments cũ
  await supabase
    .from('player_payments')
    .delete()
    .eq('match_payment_id', matchPaymentId);

  // Tạo player_payments mới
  const rows: Array<{
    match_payment_id: string;
    player_name: string;
    player_id: string | null;
    team_name: string;
    field_amount: number;
    drink_amount: number;
    vehicle_amount: number;
    other_amount: number;
    total_amount: number;
  }> = [];

  for (const team of matchData.teams) {
    const teamNameUpper = team.name.toUpperCase();
    const losingInfo = losingMap.get(teamNameUpper);
    const drinkPercent = losingInfo?.drinkPercent || 0;
    const excludedPlayers = losingInfo?.excludedPlayers || [];
    
    const teamPlayerCount = team.players.length;
    const drinkingPlayersCount = team.players.filter(p => !excludedPlayers.includes(p.name)).length;

    const drinkPerPerson = drinkPercent > 0 && drinkingPlayersCount > 0
      ? Math.ceil((matchPayment.drinkCost * drinkPercent / 100) / drinkingPlayersCount)
      : 0;

    for (const player of team.players) {
      // Tìm player_id từ danh sách registered players
      const matched = findRegisteredPlayer(player.name, player.telegramHandle, allPlayers);

      const isDrinking = !excludedPlayers.includes(player.name);
      const playerDrinkAmount = (drinkPercent > 0 && isDrinking) ? drinkPerPerson : 0;
      const hasVehicle = (matchPayment.vehiclePlayers || []).includes(player.name);
      const vehicleAmount = hasVehicle ? (matchPayment.vehicleCost || 0) : 0;
      const otherAmount = (overrideOtherCosts && overrideOtherCosts[player.name] !== undefined)
        ? (overrideOtherCosts[player.name] || 0)
        : ((matchPayment.otherCosts && matchPayment.otherCosts[player.name]) || 0);

      rows.push({
        match_payment_id: matchPaymentId,
        player_name: player.name,
        player_id: matched?.id || null,
        team_name: team.name,
        field_amount: fieldPerPerson,
        drink_amount: playerDrinkAmount,
        vehicle_amount: vehicleAmount,
        other_amount: otherAmount,
        total_amount: fieldPerPerson + playerDrinkAmount + vehicleAmount + otherAmount,
      });
    }
  }

  if (rows.length > 0) {
    const { error: insErr } = await supabase.from('player_payments').insert(rows);
    if (insErr && insErr.message?.includes('other_amount')) {
      const rowsWithoutOther = rows.map(({ other_amount, ...rest }) => rest);
      await supabase.from('player_payments').insert(rowsWithoutOther);
    }
  }

  return getPlayerPayments(matchPaymentId);
}

// ==========================================
// PAYMENT SUMMARY (for frontend)
// ==========================================

export async function getPaymentSummary(): Promise<PaymentSummary> {
  const matchData = await getMatchData();
  if (!matchData) {
    return { matchPayment: null, playerPayments: [], totalPlayers: 0, fieldPerPerson: 0, isReady: false };
  }

  const matchPayment = await getMatchPaymentByMatchId(matchData.id);
  if (!matchPayment) {
    return { matchPayment: null, playerPayments: [], totalPlayers: 0, fieldPerPerson: 0, isReady: false };
  }

  const playerPayments = await getPlayerPayments(matchPayment.id);
  const totalPlayers = matchData.teams.reduce((s, t) => s + t.players.length, 0);
  const payingPlayer = playerPayments.find(p => p.fieldAmount > 0);
  const fieldPerPerson = payingPlayer
    ? payingPlayer.fieldAmount
    : (totalPlayers > 0 ? Math.ceil(matchPayment.fieldCost / totalPlayers) : 0);

  const isReady = matchPayment.fieldCost > 0
    && matchPayment.losingTeams.length > 0
    && playerPayments.length > 0;

  return { matchPayment, playerPayments, totalPlayers, fieldPerPerson, isReady };
}

// ==========================================
// PRICE PARSER
// ==========================================

/**
 * Parse price text: "580k" → 580000, "160000" → 160000, "1.2m" → 1200000
 */
export function parsePrice(text: string): number | null {
  const cleaned = text.trim().toLowerCase().replace(/[,\.]/g, '');
  const matchK = cleaned.match(/^(\d+)k$/);
  if (matchK) return parseInt(matchK[1]) * 1000;

  const matchM = cleaned.match(/^(\d+)m$/);
  if (matchM) return parseInt(matchM[1]) * 1000000;

  const matchNum = cleaned.match(/^(\d+)$/);
  if (matchNum) return parseInt(matchNum[1]);

  return null;
}

// ==========================================
// HELPERS
// ==========================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(row: any): MatchPayment {
  return {
    id: row.id,
    matchDataId: row.match_data_id,
    fieldCost: row.field_cost || 0,
    drinkCost: row.drink_cost || 0,
    vehicleCost: row.vehicle_cost || 0,
    vehiclePlayers: row.vehicle_players || [],
    otherCosts: row.other_costs || {},
    losingTeams: row.losing_teams || [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapPlayerRow(row: any): PlayerPayment {
  return {
    id: row.id,
    matchPaymentId: row.match_payment_id,
    playerName: row.player_name,
    playerId: row.player_id,
    teamName: row.team_name,
    fieldAmount: row.field_amount || 0,
    drinkAmount: row.drink_amount || 0,
    vehicleAmount: row.vehicle_amount || 0,
    otherAmount: row.other_amount || 0,
    totalAmount: row.total_amount || 0,
    isPaid: row.is_paid || false,
    paidAt: row.paid_at,
    paymentMethod: row.payment_method || 'unpaid',
    createdAt: row.created_at,
  };
}

function findRegisteredPlayer(
  playerName: string,
  telegramHandle: string | undefined,
  players: Array<{ id: string; name: string; subNames: string[]; telegramHandle: string }>,
): { id: string } | null {
  // Priority 1: match by telegramHandle
  if (telegramHandle) {
    const nh = telegramHandle.trim().toLowerCase().replace(/^@/, '');
    for (const p of players) {
      if (p.telegramHandle) {
        const ch = p.telegramHandle.trim().toLowerCase().replace(/^@/, '');
        if (ch === nh) return { id: p.id };
      }
    }
  }

  const normalized = playerName.trim().toLowerCase();

  // Priority 2: match by subNames
  for (const p of players) {
    for (const sub of p.subNames) {
      if (sub.trim().toLowerCase() === normalized) return { id: p.id };
    }
  }

  // Priority 3: match by main name
  for (const p of players) {
    if (p.name.trim().toLowerCase() === normalized) return { id: p.id };
  }

  return null;
}

export async function sendPaymentNotification(
  playerNames: string,
  amount: number,
  senderName?: string
): Promise<void> {
  if (!playerNames) return;
  try {
    const safePlayerNames = playerNames.replace(/([_*\[\]`])/g, '\\$1');
    const formattedAmount = new Intl.NumberFormat('vi-VN').format(amount) + 'đ';

    let bodyText = `Đã nhận thanh toán của ${safePlayerNames} với số tiền ${formattedAmount}`;
    if (senderName) {
      const safeSenderName = senderName.replace(/([_*\[\]`])/g, '\\$1');
      bodyText = `${safeSenderName} đã thanh toán ${formattedAmount} cho ${safePlayerNames}`;
    }

    await fetch('https://summary-bot-sepia.vercel.app/api/notify-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Thanh toán thành công',
        body: bodyText,
      }),
    });
  } catch (err) {
    console.error('Failed to notify payment bot:', err);
  }
}

