'use client';

import { useEffect, useState, useCallback } from 'react';
import { PlayerPayment, LosingTeam, PaymentSummary } from '@/types/payment';
import { Team } from '@/types/match';
import toast, { Toaster } from 'react-hot-toast';
import { Loader2, RefreshCw } from 'lucide-react';

interface MatchInfo {
  id: string;
  teams: Team[];
  venue: { date?: string; time?: string; venue?: string };
}

export default function PaymentPage() {
  const [matchInfo, setMatchInfo] = useState<MatchInfo | null>(null);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingNoti, setSendingNoti] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [paymentModal, setPaymentModal] = useState<{ pp: PlayerPayment; mode: 'pay' | 'unpay'; method: string } | null>(null);

  const handleReconcile = async () => {
    setReconciling(true);
    const toastId = toast.loading('Đang đối soát thanh toán...');
    try {
      const res = await fetch('/api/payment/reconcile', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || 'Đối soát thành công!', { id: toastId });
        await fetchData();
      } else {
        toast.error(data.error || 'Lỗi khi đối soát thanh toán', { id: toastId });
      }
    } catch (err: unknown) {
      toast.error('Lỗi kết nối khi đối soát', { id: toastId });
    } finally {
      setReconciling(false);
    }
  };

  // Editable fields
  const [fieldCost, setFieldCost] = useState('');
  const [drinkCost, setDrinkCost] = useState('');
  const [vehicleCost, setVehicleCost] = useState('');
  const [vehiclePlayers, setVehiclePlayers] = useState<string[]>([]);
  const [otherCosts, setOtherCosts] = useState<Record<string, string>>({});
  const [losingTeams, setLosingTeams] = useState<LosingTeam[]>([]);
  const [scores, setScores] = useState<Record<string, number>>({});

  // Unified table split modal
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitFieldPlayers, setSplitFieldPlayers] = useState<string[]>([]);
  const [splitDrinkPlayers, setSplitDrinkPlayers] = useState<string[]>([]);
  const [splitVehiclePlayers, setSplitVehiclePlayers] = useState<string[]>([]);
  const [showFinalCheckoutModal, setShowFinalCheckoutModal] = useState(false);
  const [checkoutNote, setCheckoutNote] = useState('');
  const [guestCost, setGuestCost] = useState('');

  // Format number with dots (e.g. 500000 -> "500.000")
  const formatNumberInput = (value: string): string => {
    const digits = value.replace(/\D/g, '');
    if (!digits) return '';
    return new Intl.NumberFormat('vi-VN').format(parseInt(digits));
  };

  // Parse formatted number back to raw digits (e.g. "500.000" -> "500000")
  const parseFormattedNumber = (value: string): string => {
    return value.replace(/\D/g, '');
  };
  const fetchData = useCallback(async () => {
    try {
      const [matchRes, paymentRes] = await Promise.all([
        fetch('/api/match'),
        fetch('/api/payment'),
      ]);
      const matchJson = await matchRes.json();
      const matchData = matchJson.matchData;
      const paymentData: PaymentSummary = await paymentRes.json();

      if (matchData) {
        setMatchInfo({ id: matchData.id, teams: matchData.teams || [], venue: matchData.venue || {} });
      }
      setSummary(paymentData);

      if (paymentData.matchPayment) {
        setFieldCost(paymentData.matchPayment.fieldCost ? formatNumberInput(paymentData.matchPayment.fieldCost.toString()) : '');
        setDrinkCost(paymentData.matchPayment.drinkCost ? formatNumberInput(paymentData.matchPayment.drinkCost.toString()) : '');
        setVehicleCost(paymentData.matchPayment.vehicleCost ? formatNumberInput(paymentData.matchPayment.vehicleCost.toString()) : '');
        setVehiclePlayers(paymentData.matchPayment.vehiclePlayers || []);

        // Rebuild otherCosts
        const oc: Record<string, string> = {};
        if (paymentData.playerPayments) {
          for (const pp of paymentData.playerPayments) {
            if (pp.otherAmount && pp.otherAmount > 0) {
              oc[pp.playerName] = formatNumberInput(pp.otherAmount.toString());
            }
          }
        }
        if (paymentData.matchPayment.otherCosts) {
          for (const [pName, amt] of Object.entries(paymentData.matchPayment.otherCosts)) {
            if (amt > 0 && !oc[pName]) {
              oc[pName] = formatNumberInput(amt.toString());
            }
          }
        }
        setOtherCosts(oc);
        
        const guestPlayer = paymentData.playerPayments?.find(p => p.playerName === 'Team đối' || p.teamName === 'Team đối');
        if (guestPlayer && guestPlayer.totalAmount > 0) {
          setGuestCost(formatNumberInput(guestPlayer.totalAmount.toString()));
        } else {
          setGuestCost('');
        }

        let lt = paymentData.matchPayment.losingTeams || [];
        if (lt.length === 0 && matchData?.teams?.length === 1) {
          lt = [{ teamName: matchData.teams[0].name, score: 0, drinkPercent: 100 }];
        }
        setLosingTeams(lt);

        // Rebuild scores from losing teams
        const s: Record<string, number> = {};
        for (const ltItem of lt) {
          s[ltItem.teamName] = ltItem.score;
        }
        // Add winning team scores too (not in losingTeams)
        if (matchData?.teams) {
          for (const t of matchData.teams) {
            if (s[t.name] === undefined) s[t.name] = 0;
          }
          if (matchData.teams.length === 1) {
            if (s['AWAY'] === undefined) s['AWAY'] = 0;
          }
        }
        setScores(s);
      } else if (matchData?.teams) {
        const s: Record<string, number> = {};
        for (const t of matchData.teams) {
          s[t.name] = 0;
        }
        if (matchData.teams.length === 1) {
          s['AWAY'] = 0;
          setLosingTeams([{ teamName: matchData.teams[0].name, score: 0, drinkPercent: 100 }]);
        }
        setScores(s);
      }
    } catch (err) {
      console.error('Failed to fetch:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Tự động tính losingTeams từ scores
  const computeLosingTeams = (newScores: Record<string, number>): LosingTeam[] => {
    const teams = Object.entries(newScores);
    if (teams.length === 1) {
      return [{ teamName: teams[0][0], score: teams[0][1], drinkPercent: 100 }];
    }
    if (teams.length < 2) return [];

    // Sort by score ascending (losers first)
    const sorted = [...teams].sort((a, b) => a[1] - b[1]);
    const maxScore = sorted[sorted.length - 1][1];

    if (teams.length === 2) {
      const loser = sorted[0];
      if (loser[1] >= maxScore) {
        // Hoà: 2 đội chia đều tiền nước (50/50)
        return [
          { teamName: sorted[0][0], score: sorted[0][1], drinkPercent: 50 },
          { teamName: sorted[1][0], score: sorted[1][1], drinkPercent: 50 },
        ];
      }
      // Team thua chịu 100% tiền nước
      return [{ teamName: loser[0], score: loser[1], drinkPercent: 100 }];
    } else {
      // 3-team: 2 team thua
      // Winner = team with highest score
      const winner = sorted[sorted.length - 1];
      const losers = sorted.filter(t => t[0] !== winner[0]);

      if (losers.length < 2) return [];
      // Check if all scores tied
      if (losers.every(l => l[1] === maxScore)) return [];

      // Team có tỉ số bé nhất → 70%, team thua còn lại → 30%
      const worstScore = losers[0][1];
      const bestLoserScore = losers[1][1];

      if (worstScore === bestLoserScore) {
        // 2 team thua cùng tỉ số → chia đều 50/50
        return [
          { teamName: losers[0][0], score: losers[0][1], drinkPercent: 50 },
          { teamName: losers[1][0], score: losers[1][1], drinkPercent: 50 },
        ];
      }

      return [
        { teamName: losers[0][0], score: worstScore, drinkPercent: 70 },
        { teamName: losers[1][0], score: bestLoserScore, drinkPercent: 30 },
      ];
    }
  };

  const handleScoreChange = (teamName: string, score: number) => {
    const newScores = { ...scores, [teamName]: score };
    setScores(newScores);
    setLosingTeams(computeLosingTeams(newScores));
  };

  const handleSaveClick = () => {
    const allPlayers = matchInfo?.teams?.flatMap(t => t.players) || [];
    if (allPlayers.length === 0) {
      toast.error('Chưa có thông tin danh sách cầu thủ!');
      return;
    }

    // 1. Tiền sân: default all players, or previously paying field players
    if (summary?.playerPayments && summary.playerPayments.length > 0) {
      const payingField = summary.playerPayments.filter(p => p.fieldAmount > 0).map(p => p.playerName);
      setSplitFieldPlayers(payingField.length > 0 ? payingField : allPlayers.map(p => p.name));
    } else {
      setSplitFieldPlayers(allPlayers.map(p => p.name));
    }

    // 2. Tiền nước:
    // If previously saved with paying drink players, preserve them
    if (summary?.playerPayments && summary.playerPayments.some(p => p.drinkAmount > 0)) {
      setSplitDrinkPlayers(summary.playerPayments.filter(p => p.drinkAmount > 0).map(p => p.playerName));
    } else if (matchInfo?.teams && matchInfo.teams.length > 1 && losingTeams.length > 0) {
      // Pre-tick losing teams
      const losingNames = new Set(losingTeams.map(lt => lt.teamName.toUpperCase()));
      const losingPlayers = matchInfo.teams
        .filter(t => losingNames.has(t.name.toUpperCase()))
        .flatMap(t => t.players.map(p => p.name));
      setSplitDrinkPlayers(losingPlayers.length > 0 ? losingPlayers : allPlayers.map(p => p.name));
    } else {
      setSplitDrinkPlayers(allPlayers.map(p => p.name));
    }

    // 3. Tiền xe:
    if (vehiclePlayers.length > 0) {
      setSplitVehiclePlayers(vehiclePlayers);
    } else if (summary?.playerPayments && summary.playerPayments.some(p => p.vehicleAmount > 0)) {
      setSplitVehiclePlayers(summary.playerPayments.filter(p => p.vehicleAmount > 0).map(p => p.playerName));
    } else {
      setSplitVehiclePlayers([]);
    }

    setShowSplitModal(true);
  };

  const togglePlayerField = (playerName: string) => {
    setSplitFieldPlayers(prev =>
      prev.includes(playerName) ? prev.filter(n => n !== playerName) : [...prev, playerName]
    );
  };

  const togglePlayerDrink = (playerName: string) => {
    setSplitDrinkPlayers(prev =>
      prev.includes(playerName) ? prev.filter(n => n !== playerName) : [...prev, playerName]
    );
  };

  const togglePlayerVehicle = (playerName: string) => {
    setSplitVehiclePlayers(prev =>
      prev.includes(playerName) ? prev.filter(n => n !== playerName) : [...prev, playerName]
    );
  };

  const toggleAllField = () => {
    const allNames = matchInfo?.teams?.flatMap(t => t.players.map(p => p.name)) || [];
    if (splitFieldPlayers.length === allNames.length) {
      setSplitFieldPlayers([]);
    } else {
      setSplitFieldPlayers(allNames);
    }
  };

  const toggleAllDrink = () => {
    const allNames = matchInfo?.teams?.flatMap(t => t.players.map(p => p.name)) || [];
    if (splitDrinkPlayers.length === allNames.length) {
      setSplitDrinkPlayers([]);
    } else {
      setSplitDrinkPlayers(allNames);
    }
  };

  const toggleAllVehicle = () => {
    const allNames = matchInfo?.teams?.flatMap(t => t.players.map(p => p.name)) || [];
    if (splitVehiclePlayers.length === allNames.length) {
      setSplitVehiclePlayers([]);
    } else {
      setSplitVehiclePlayers(allNames);
    }
  };

  const executeSaveFromModal = async () => {
    setSaving(true);
    try {
      const rawFieldCost = parseInt(parseFormattedNumber(fieldCost)) || 0;
      const rawDrinkCost = parseInt(parseFormattedNumber(drinkCost)) || 0;
      const rawVehicleCost = parseInt(parseFormattedNumber(vehicleCost)) || 0;
      const rawGuestCost = parseInt(parseFormattedNumber(guestCost)) || 0;

      const numField = splitFieldPlayers.length;
      const numDrink = splitDrinkPlayers.length;
      const numVehicle = splitVehiclePlayers.length;

      const fieldPerPerson = numField > 0 ? Math.ceil(rawFieldCost / numField) : 0;
      const drinkPerPerson = numDrink > 0 ? Math.ceil(rawDrinkCost / numDrink) : 0;
      const vehiclePerPerson = rawVehicleCost; // Tiền xe là giá cố định / 1 người

      const allPlayers = matchInfo?.teams?.flatMap(t => t.players) || [];

      const cleanOtherCosts: Record<string, number> = {};
      for (const [pName, valStr] of Object.entries(otherCosts)) {
        const amt = parseInt(parseFormattedNumber(valStr)) || 0;
        if (amt > 0) cleanOtherCosts[pName] = amt;
      }

      const customPlayers: Array<{
        playerName: string;
        teamName?: string;
        fieldAmount: number;
        drinkAmount: number;
        vehicleAmount: number;
        otherAmount: number;
        totalAmount: number;
      }> = allPlayers.map(p => {
        const hasField = splitFieldPlayers.includes(p.name);
        const hasDrink = splitDrinkPlayers.includes(p.name);
        const hasVehicle = splitVehiclePlayers.includes(p.name);
        const pOther = cleanOtherCosts[p.name] || 0;

        const pField = hasField ? fieldPerPerson : 0;
        const pDrink = hasDrink ? drinkPerPerson : 0;
        const pVehicle = hasVehicle ? vehiclePerPerson : 0;
        const pTotal = pField + pDrink + pVehicle + pOther;

        return {
          playerName: p.name,
          fieldAmount: pField,
          drinkAmount: pDrink,
          vehicleAmount: pVehicle,
          otherAmount: pOther,
          totalAmount: pTotal,
        };
      });

      // Thêm record thanh toán cho team đối / khách (để có thể quét QR thanh toán)
      if (rawGuestCost > 0) {
        customPlayers.push({
          playerName: 'Team đối',
          teamName: 'Team đối',
          fieldAmount: rawGuestCost,
          drinkAmount: 0,
          vehicleAmount: 0,
          otherAmount: 0,
          totalAmount: rawGuestCost,
        });
      }

      // Update losingTeams excluded players (those not sharing drink)
      const updatedLosingTeams = losingTeams.map(lt => {
        const team = matchInfo?.teams.find(t => t.name === lt.teamName);
        if (!team) return lt;
        const excluded = team.players
          .map(p => p.name)
          .filter(name => !splitDrinkPlayers.includes(name));
        return { ...lt, excludedPlayers: excluded };
      });

      const res = await fetch('/api/payment', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fieldCost: rawFieldCost,
          drinkCost: rawDrinkCost,
          vehicleCost: rawVehicleCost,
          vehiclePlayers: splitVehiclePlayers,
          otherCosts: cleanOtherCosts,
          losingTeams: updatedLosingTeams,
          customPlayers,
        }),
      });

      if (!res.ok) throw new Error('Lỗi khi lưu dữ liệu');
      const data = await res.json();
      setSummary(data);
      setVehiclePlayers(splitVehiclePlayers);
      setShowSplitModal(false);
      toast.success('Đã lưu & tính toán thành công!');
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : 'Lỗi khi lưu');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Bạn có chắc muốn xoá toàn bộ dữ liệu thanh toán trận này? Tiền sân và nước sẽ về 0, tất cả khoản thu đều bị xoá.')) {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset' }),
      });
      const data = await res.json();
      setSummary(data);
      setFieldCost('');
      setDrinkCost('');
      setVehicleCost('');
      setGuestCost('');
      setVehiclePlayers([]);
      setSplitFieldPlayers([]);
      setSplitDrinkPlayers([]);
      setSplitVehiclePlayers([]);
      setOtherCosts({});
      setScores({});
      setLosingTeams([]);
      toast.success('Đã xoá trắng dữ liệu!');
    } catch (err) {
      console.error(err);
      toast.error('Lỗi khi xoá dữ liệu');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePaid = async (pp: PlayerPayment, method: string = 'manual') => {
    const action = pp.isPaid ? 'mark-unpaid' : 'mark-paid';
    try {
      const res = await fetch('/api/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, paymentId: pp.id, method }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi xử lý thanh toán');

      await fetchData();
      toast.success(pp.isPaid ? 'Bỏ đánh dấu thanh toán' : `Thanh toán thành công qua ${labelForMethod(method)}`);
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : 'Lỗi khi cập nhật trạng thái');
    }
  };

  const openPayModal = (pp: PlayerPayment) => {
    if (pp.isPaid) {
      setPaymentModal({ pp, mode: 'unpay', method: pp.paymentMethod || 'manual' });
    } else {
      setPaymentModal({ pp, mode: 'pay', method: 'payos' });
    }
  };

  const confirmPaymentModal = async () => {
    if (!paymentModal) return;
    const { pp, mode, method } = paymentModal;
    setPaymentModal(null);
    await handleTogglePaid(mode === 'unpay' ? { ...pp, isPaid: true } : pp, method);
  };

  const handleAutoCheckoutApp = () => {
    setShowConfirmModal(true);
  };

  const executeAutoCheckoutApp = async () => {
    setShowConfirmModal(false);
    setSaving(true);
    try {
      const res = await fetch('/api/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'auto-checkout-app' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi xử lý');
      
      setSummary(data.summary);
      const { successCount, skipCount } = data.stats;
      toast.success(`Đã tự động thu của ${successCount} người! Bỏ qua ${skipCount} người (số dư không đủ/chưa liên kết).`, { duration: 5000 });
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : 'Lỗi kết nối máy chủ');
    } finally {
      setSaving(false);
    }
  };

  const formatVND = (amount: number) => new Intl.NumberFormat('vi-VN').format(amount) + 'đ';

  // Helper: normalize value → human label
  const labelForMethod = (m: string) => {
    const clean = (m || '').replace(/[\[\]]/g, '').trim().toLowerCase();
    if (clean === 'free' || clean === 'miễn phí') return 'Miễn phí';
    if (clean === 'app' || clean.includes('app')) return 'App ⚽';
    if (
      clean.includes('payos') ||
      clean.includes('gateway') ||
      clean.includes('kos') ||
      clean.includes('qr')
    ) {
      return '🏦 QR Ngân hàng';
    }
    if (clean.includes('other') || clean.includes('tiền mặt')) return '💵 Tiền mặt';
    if (clean.includes('manual') || clean.includes('thủ công')) return 'Thủ công';
    if (clean === 'unpaid' || clean === '') return 'Chưa TT';
    return '🏦 QR Ngân hàng';
  };

  const handleSendNotification = async () => {
    if (!summary) return;
    setSendingNoti(true);
    try {
      // Step 1: Lưu lịch sử trận đấu (giống /tiso) — API tự skip nếu 1 team
      try {
        const historyRes = await fetch('/api/payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save-history', scores }),
        });
        const historyData = await historyRes.json();
        if (historyRes.ok && historyData.ok) {
          if (historyData.skipped) {
            // 1 team, skip silently
          } else {
            toast.success(`📊 Đã lưu tỉ số & cập nhật thống kê ${historyData.playerCount} cầu thủ!`, { duration: 3000 });
          }
        } else if (!historyRes.ok) {
          console.error('Save history error:', historyData.error);
          toast.error('⚠️ Lưu tỉ số thất bại: ' + (historyData.error || 'Unknown'));
        }
      } catch (historyErr) {
        console.error('Save history error:', historyErr);
        toast.error('⚠️ Lỗi khi lưu tỉ số trận đấu');
      }

      // Step 2: Gửi thông báo Chốt Thanh Toán
      const venue = matchInfo?.venue;
      const dateStr = venue?.date ?? '';
      const timeStr = venue?.time ?? '';
      const venueStr = venue?.venue ?? '';
      const title = `CHỐT THANH TOÁN TRẬN  ${dateStr}${timeStr ? ` - ${timeStr}` : ''}${venueStr ? ` - ${venueStr}` : ''}`;

      const allPlayers = summary.playerPayments || [];

      // Chi phí trận đấu
      const rawFieldCost = parseInt(parseFormattedNumber(fieldCost)) || summary?.matchPayment?.fieldCost || 0;
      const rawDrinkCost = parseInt(parseFormattedNumber(drinkCost)) || summary?.matchPayment?.drinkCost || 0;
      const rawGuestCost = parseInt(parseFormattedNumber(guestCost)) || summary?.playerPayments?.find(p => p.playerName === 'Team đối' || p.teamName === 'Team đối')?.totalAmount || 0;
      const totalOtherCost = Object.values(otherCosts).reduce((s, v) => s + (parseInt(parseFormattedNumber(v)) || 0), 0)
        || (summary?.playerPayments ? summary.playerPayments.reduce((s, p) => s + (p.otherAmount || 0), 0) : 0)
        || (summary?.matchPayment?.otherCosts ? Object.values(summary.matchPayment.otherCosts).reduce((s, v) => s + v, 0) : 0);

      // Tiền xe cố định / 1 người -> Tổng tiền xe = tổng số tiền xe thu từ các cầu thủ (hoặc số người đi xe * tiền xe)
      const totalVehicleCost = (summary?.playerPayments && summary.playerPayments.length > 0)
        ? summary.playerPayments.reduce((s, p) => s + (p.vehicleAmount || 0), 0)
        : (splitVehiclePlayers.length * (parseInt(parseFormattedNumber(vehicleCost)) || 0));

      // Tổng cộng bao gồm tiền team đối (tiền khách) nếu có
      const totalCost = (rawFieldCost + totalVehicleCost + rawDrinkCost + totalOtherCost + rawGuestCost) > 0
        ? (rawFieldCost + totalVehicleCost + rawDrinkCost + totalOtherCost + rawGuestCost)
        : (summary?.playerPayments?.reduce((s, p) => s + p.totalAmount, 0) || 0);

      const isOtherPayment = (m: string) => {
        const clean = (m || '').replace(/[\[\]]/g, '').trim().toLowerCase();
        return clean.includes('other') || clean.includes('tiền mặt') || clean === 'manual' || clean === 'thủ công';
      };

      const otherAmount = allPlayers
        .filter(p => p.isPaid && isOtherPayment(p.paymentMethod))
        .reduce((s, p) => s + p.totalAmount, 0);

      const remainingAmount = totalCost - otherAmount;

      const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n);

      const lines = [
        `Sân: ${fmt(rawFieldCost)}đ`,
        `Gửi xe: ${fmt(totalVehicleCost)}đ`,
        `Nước: ${fmt(rawDrinkCost)}đ`,
        `Khác: ${fmt(totalOtherCost)}đ`,
      ];

      if (rawGuestCost > 0) {
        lines.push(`Team đối: ${fmt(rawGuestCost)}đ`);
      }

      lines.push(
        '----------------------------------------------',
        `Tổng cộng: ${fmt(totalCost)}đ`,
        `Khác/Tiền Mặt: ${fmt(otherAmount)}đ`,
        '----------------------------------------------',
        `Còn lại: ${fmt(remainingAmount)}đ`,
      );

      if (checkoutNote && checkoutNote.trim()) {
        const safeNote = checkoutNote.trim().replace(/([_*`\[])/g, '\\$1');
        lines.push(`Note: ${safeNote}`);
      }

      const body = lines.join('\n');

      const res = await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body }),
      });

      if (!res.ok) throw new Error('Gửi thông báo thất bại');
      toast.success('📣 Đã gửi thông báo Chốt Thanh Toán!');
      setCheckoutNote('');

      // Step 3: Tự động reset trận đấu (giống lệnh /reset) để làm sạch dữ liệu cho trận sau
      try {
        const resetRes = await fetch('/api/payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reset-match' }),
        });
        if (resetRes.ok) {
          toast.success('🗑️ Đã xoá & reset dữ liệu trận đấu (giống lệnh /reset)!', { duration: 4000 });
          await fetchData();
        }
      } catch (resetErr) {
        console.error('Reset match error:', resetErr);
      }
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : 'Lỗi khi gửi thông báo');
    } finally {
      setSendingNoti(false);
    }
  };

  if (loading) {
    return <div style={cardStyle}><div style={{ padding: '20px', textAlign: 'center', color: '#8a8aaa' }}>Đang tải...</div></div>;
  }

  const teams = matchInfo?.teams || [];
  const playerPayments = summary?.playerPayments || [];
  const paidCount = playerPayments.filter(p => p.isPaid).length;
  const totalAmount = playerPayments.reduce((s, p) => s + p.totalAmount, 0);
  const paidAmount = playerPayments.filter(p => p.isPaid).reduce((s, p) => s + p.totalAmount, 0);

  // Tổng tiền theo phương thức thanh toán
  const isQR = (m: string) => {
    const clean = (m || '').replace(/[\[\]]/g, '').trim().toLowerCase();
    return clean.includes('payos') || clean.includes('gateway') || clean.includes('kos') || clean.includes('qr');
  };

  const paidByApp   = playerPayments.filter(p => p.isPaid && p.paymentMethod === 'app').reduce((s, p) => s + p.totalAmount, 0);
  const paidByQR    = playerPayments.filter(p => p.isPaid && isQR(p.paymentMethod)).reduce((s, p) => s + p.totalAmount, 0);
  const paidByOther = playerPayments.filter(p => p.isPaid && p.paymentMethod === 'other').reduce((s, p) => s + p.totalAmount, 0);
  const countByApp   = playerPayments.filter(p => p.isPaid && p.paymentMethod === 'app').length;
  const countByQR    = playerPayments.filter(p => p.isPaid && isQR(p.paymentMethod)).length;
  const countByOther = playerPayments.filter(p => p.isPaid && p.paymentMethod === 'other').length;

  return (
    <div>
      <Toaster position="top-center" />
      {/* Thông tin tiền sân & nước */}
      <div className="admin-card" style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <h2 style={sectionTitleStyle}>💰 Thanh toán trận đấu</h2>
        </div>

        {matchInfo?.venue?.date && (
          <div style={{ fontSize: 12, color: '#8a8aaa', marginBottom: 12 }}>
            📅 {matchInfo.venue.date} {matchInfo.venue.time && `- ⏰ ${matchInfo.venue.time}`} {matchInfo.venue.venue && `- 📍 ${matchInfo.venue.venue}`}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '16px' }}>
          <div>
            <label style={labelStyle}>Tiền sân (VND)</label>
            <input
              style={inputStyle}
              type="text"
              inputMode="numeric"
              placeholder="VD: 580.000"
              value={fieldCost}
              onChange={e => setFieldCost(formatNumberInput(e.target.value))}
            />
          </div>
          <div>
            <label style={labelStyle}>Tiền nước (VND) - optional</label>
            <input
              style={inputStyle}
              type="text"
              inputMode="numeric"
              placeholder="VD: 160.000"
              value={drinkCost}
              onChange={e => setDrinkCost(formatNumberInput(e.target.value))}
            />
          </div>
          <div>
            <label style={labelStyle}>Tiền xe (VND/người) - optional</label>
            <input
              style={inputStyle}
              type="text"
              inputMode="numeric"
              placeholder="VD: 10.000"
              value={vehicleCost}
              onChange={e => setVehicleCost(formatNumberInput(e.target.value))}
            />
          </div>
          <div>
            <label style={labelStyle}>Tiền khách (VND) - optional</label>
            <input
              style={inputStyle}
              type="text"
              inputMode="numeric"
              placeholder="VD: 300.000"
              value={guestCost}
              onChange={e => setGuestCost(formatNumberInput(e.target.value))}
            />
          </div>
        </div>

        {/* Tỉ số để xác định team thua */}
        {teams.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle}>Tỉ số trận đấu</label>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {teams.length === 1 ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#4a4a6a' }}>
                      🔴 {teams[0].name === 'Home' ? 'ChamHetFC' : teams[0].name}
                    </span>
                    <input
                      style={{ ...inputStyle, width: 60, textAlign: 'center', padding: '8px' }}
                      type="number"
                      min="0"
                      value={scores[teams[0].name] ?? scores['ChamHetFC'] ?? 0}
                      onChange={e => handleScoreChange(teams[0].name, parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <span style={{ color: '#ccc', fontWeight: 700 }}>-</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#4a4a6a' }}>
                      ⚫ Đội ngoài
                    </span>
                    <input
                      style={{ ...inputStyle, width: 60, textAlign: 'center', padding: '8px' }}
                      type="number"
                      min="0"
                      value={scores['AWAY'] ?? scores['Đội ngoài'] ?? 0}
                      onChange={e => handleScoreChange('AWAY', parseInt(e.target.value) || 0)}
                    />
                  </div>
                </>
              ) : (
                teams.map((t, idx) => (
                  <div key={t.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#4a4a6a' }}>
                      {t.name === 'HOME' ? '⚪' : t.name === 'AWAY' ? '⚫' : '🟠'} {t.name}
                    </span>
                    <input
                      style={{ ...inputStyle, width: 60, textAlign: 'center', padding: '8px' }}
                      type="number"
                      min="0"
                      value={scores[t.name] ?? 0}
                      onChange={e => handleScoreChange(t.name, parseInt(e.target.value) || 0)}
                    />
                    {idx < teams.length - 1 && <span style={{ color: '#ccc', fontWeight: 700 }}>-</span>}
                  </div>
                ))
              )}
            </div>

            {losingTeams.length > 0 && teams.length > 1 && (
              <div style={{ marginTop: 8, fontSize: 12, color: '#e65100', fontWeight: 600 }}>
                🍺 Tiền nước: {losingTeams.map(lt =>
                  `${lt.teamName} (${lt.drinkPercent}%)`
                ).join(', ')}
              </div>
            )}
          </div>
        )}

        <div className="admin-save-row">
          <button
            style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}
            onClick={handleSaveClick}
            disabled={saving}
          >
            {saving ? '⏳ Đang lưu...' : '💾 Lưu & Tính toán'}
          </button>
          <button
            style={{ 
              padding: '12px 20px', borderRadius: 12, fontSize: 13, fontWeight: 700, 
              cursor: 'pointer', background: '#f5f5f5', color: '#4a4a6a', border: '1px solid #ddd',
              opacity: saving ? 0.6 : 1
            }}
            onClick={handleReset}
            disabled={saving}
          >
            🔄 Xoá dữ liệu làm lại
          </button>
        </div>
      </div>

      {/* Danh sách thanh toán */}
      {playerPayments.length > 0 && (
        <div style={{ ...cardStyle, marginTop: 16 }}>
          <div className="admin-payment-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h2 style={sectionTitleStyle}>📋 Danh sách thanh toán</h2>
              <span style={{ fontSize: 12, color: '#8a8aaa' }}>
                {paidCount}/{playerPayments.length} đã thanh toán • {formatVND(paidAmount)}/{formatVND(totalAmount)}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                onClick={handleReconcile}
                disabled={saving || sendingNoti || reconciling}
                style={{
                  ...btnPrimary,
                  background: 'linear-gradient(135deg, #2e7d32, #43a047)',
                  padding: '8px 16px',
                  borderRadius: '12px',
                  opacity: (saving || sendingNoti || reconciling) ? 0.6 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.2s ease',
                }}
              >
                {reconciling ? (
                  <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                ) : (
                  <RefreshCw size={14} />
                )}
                Đối soát
              </button>
              {playerPayments.length > paidCount && (
                <button
                  onClick={handleAutoCheckoutApp}
                  disabled={saving || sendingNoti || reconciling}
                  style={{
                    ...btnPrimary,
                    background: 'linear-gradient(135deg, #1976d2, #2196f3)',
                    padding: '8px 16px',
                    borderRadius: '12px',
                    opacity: saving ? 0.6 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  ⚽ Auto Thanh Toán
                </button>
              )}
              <button
                onClick={() => setShowFinalCheckoutModal(true)}
                disabled={saving || sendingNoti || reconciling}
                style={{
                  ...btnPrimary,
                  background: sendingNoti
                    ? 'linear-gradient(135deg, #7b1fa2, #9c27b0)'
                    : 'linear-gradient(135deg, #6a1b9a, #8e24aa)',
                  padding: '8px 16px',
                  borderRadius: '12px',
                  opacity: sendingNoti ? 0.7 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.2s ease',
                }}
              >
                {sendingNoti ? '⏳ Đang gửi...' : '📣 Chốt Thanh Toán'}
              </button>
            </div>
          </div>

          {/* Progress bar */}
          <div style={{ height: 6, background: '#f0f0f0', borderRadius: 3, marginBottom: 16, overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${playerPayments.length > 0 ? (paidCount / playerPayments.length) * 100 : 0}%`,
              background: 'linear-gradient(90deg, #2e7d32, #4caf50)',
              borderRadius: 3,
              transition: 'width 0.3s ease',
            }} />
          </div>

          {/* Thống kê theo phương thức thanh toán */}
          {paidCount > 0 && (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 10,
              marginBottom: 16,
            }}>
              {/* App */}
              <div style={{
                padding: '12px',
                borderRadius: 12,
                background: 'linear-gradient(135deg, rgba(25,118,210,0.08), rgba(33,150,243,0.12))',
                border: '1px solid rgba(25,118,210,0.15)',
                textAlign: 'center',
              }}>
                <div style={{ fontSize: 18, marginBottom: 4 }}>⚽</div>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#1976d2', textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: 4 }}>
                  App (Bóng)
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#1565c0' }}>
                  {formatVND(paidByApp)}
                </div>
                <div style={{ fontSize: 10, color: '#64b5f6', fontWeight: 600, marginTop: 2 }}>
                  {countByApp} người
                </div>
              </div>
              {/* QR Bank */}
              <div style={{
                padding: '12px',
                borderRadius: 12,
                background: 'linear-gradient(135deg, rgba(46,125,50,0.08), rgba(76,175,80,0.12))',
                border: '1px solid rgba(46,125,50,0.15)',
                textAlign: 'center',
              }}>
                <div style={{ fontSize: 18, marginBottom: 4 }}>🏦</div>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#2e7d32', textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: 4 }}>
                  QR Ngân hàng
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#1b5e20' }}>
                  {formatVND(paidByQR)}
                </div>
                <div style={{ fontSize: 10, color: '#66bb6a', fontWeight: 600, marginTop: 2 }}>
                  {countByQR} người
                </div>
              </div>
              {/* Khác */}
              <div style={{
                padding: '12px',
                borderRadius: 12,
                background: 'linear-gradient(135deg, rgba(230,81,0,0.08), rgba(255,152,0,0.12))',
                border: '1px solid rgba(230,81,0,0.15)',
                textAlign: 'center',
              }}>
                <div style={{ fontSize: 18, marginBottom: 4 }}>💵</div>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#e65100', textTransform: 'uppercase', letterSpacing: '0.3px', marginBottom: 4 }}>
                  Khác / Tiền mặt
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#bf360c' }}>
                  {formatVND(paidByOther)}
                </div>
                <div style={{ fontSize: 10, color: '#ff9800', fontWeight: 600, marginTop: 2 }}>
                  {countByOther} người
                </div>
              </div>
            </div>
          )}

          {/* Group by team */}
          {teams.map(team => {
            const teamPlayers = playerPayments.filter(p => p.teamName === team.name);
            if (teamPlayers.length === 0) return null;

            const isLosingTeam = losingTeams.some(lt => lt.teamName === team.name);
            const losingInfo = losingTeams.find(lt => lt.teamName === team.name);
            const isDraw = teams.length === 2 && losingTeams.length === 2 && losingTeams.every(lt => lt.drinkPercent === 50);

            const displayLabel = teams.length === 1 
              ? '— Chia đều tiền sân & nước' 
              : isDraw 
                ? '— Hoà 🤝 Nước 50%' 
                : isLosingTeam 
                  ? `— Nước ${losingInfo?.drinkPercent}%` 
                  : '— Thắng 🏆';

            const displayColor = teams.length === 1
              ? '#1a1a2e'
              : isDraw 
                ? '#e65100' 
                : isLosingTeam 
                  ? '#c62828' 
                  : '#2e7d32';

            const teamTotalField = teamPlayers.reduce((s, p) => s + p.fieldAmount, 0);
            const teamTotalDrink = teamPlayers.reduce((s, p) => s + p.drinkAmount, 0);
            const teamTotalVehicle = teamPlayers.reduce((s, p) => s + p.vehicleAmount, 0);
            const teamTotalOther = teamPlayers.reduce((s, p) => s + (p.otherAmount || 0), 0);
            const teamTotalAmount = teamPlayers.reduce((s, p) => s + p.totalAmount, 0);
            const teamPaidCount = teamPlayers.filter(p => p.isPaid).length;

            return (
              <div key={team.name} style={{ marginBottom: 20 }}>
                <div style={{
                  fontSize: 13, fontWeight: 700, color: displayColor,
                  marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {team.name === 'HOME' ? '⚪ ' : team.name === 'AWAY' ? '⚫ ' : '🟠 '}
                    {team.name} ({teamPlayers.length} người)
                    <span style={{ fontSize: 11, fontWeight: 600, color: teams.length === 1 ? '#8a8aaa' : '#e65100' }}>
                      {displayLabel}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, color: '#8a8aaa', fontWeight: 600 }}>
                    {teamPaidCount}/{teamPlayers.length} đã thanh toán
                  </span>
                </div>

                <div style={{
                  overflowX: 'auto',
                  borderRadius: 12,
                  border: '1px solid #eee',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.03)',
                  background: 'white',
                }}>
                  <table style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: 13,
                    textAlign: 'left',
                    minWidth: 680,
                  }}>
                    <thead>
                      <tr style={{
                        background: '#f8f9fa',
                        borderBottom: '1px solid #eee',
                        color: '#6c757d',
                        fontSize: 11,
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                      }}>
                        <th style={{ padding: '10px 12px', textAlign: 'center', width: 45 }}>STT</th>
                        <th style={{ padding: '10px 12px' }}>Cầu thủ</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Tiền sân</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Tiền nước</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Tiền xe</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Chi phí khác</th>
                        <th style={{ padding: '10px 12px', textAlign: 'center' }}>Trạng thái</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right', fontWeight: 800 }}>Tổng tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teamPlayers.map((pp, idx) => (
                        <tr
                          key={pp.id}
                          onClick={() => openPayModal(pp)}
                          style={{
                            borderBottom: '1px solid #f2f2f2',
                            cursor: 'pointer',
                            transition: 'background 0.15s',
                            background: pp.isPaid ? 'rgba(46,125,50,0.03)' : 'transparent',
                          }}
                          onMouseEnter={e => (e.currentTarget.style.background = pp.isPaid ? 'rgba(46,125,50,0.08)' : '#fafafa')}
                          onMouseLeave={e => (e.currentTarget.style.background = pp.isPaid ? 'rgba(46,125,50,0.03)' : 'transparent')}
                        >
                          <td style={{ padding: '10px 12px', textAlign: 'center', color: '#8a8aaa', fontSize: 12 }}>
                            {idx + 1}
                          </td>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div style={{
                                width: 18, height: 18, borderRadius: 4,
                                border: `2px solid ${pp.isPaid ? '#2e7d32' : '#ccc'}`,
                                background: pp.isPaid ? '#2e7d32' : 'white',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 11, color: 'white', fontWeight: 700,
                                flexShrink: 0,
                              }}>
                                {pp.isPaid && '✓'}
                              </div>
                              <span style={{
                                fontWeight: 600,
                                color: pp.totalAmount === 0 ? '#8a8aaa' : (pp.isPaid ? '#2e7d32' : '#1a1a2e'),
                                textDecoration: (pp.isPaid && pp.totalAmount > 0) ? 'line-through' : 'none',
                              }}>
                                {pp.playerName}
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', color: pp.fieldAmount > 0 ? '#1a1a2e' : '#aaa' }}>
                            {pp.fieldAmount > 0 ? formatVND(pp.fieldAmount) : '—'}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', color: pp.drinkAmount > 0 ? '#e65100' : '#aaa', fontWeight: pp.drinkAmount > 0 ? 600 : 400 }}>
                            {pp.drinkAmount > 0 ? formatVND(pp.drinkAmount) : '—'}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', color: pp.vehicleAmount > 0 ? '#1976d2' : '#aaa', fontWeight: pp.vehicleAmount > 0 ? 600 : 400 }}>
                            {pp.vehicleAmount > 0 ? formatVND(pp.vehicleAmount) : '—'}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', color: pp.otherAmount > 0 ? '#bf360c' : '#aaa', fontWeight: pp.otherAmount > 0 ? 600 : 400 }}>
                            {pp.otherAmount > 0 ? formatVND(pp.otherAmount) : '—'}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                            {pp.totalAmount === 0 ? (
                              <span style={{
                                display: 'inline-block',
                                padding: '3px 8px',
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 700,
                                background: '#f0f0f0',
                                color: '#777',
                              }}>
                                Miễn phí
                              </span>
                            ) : pp.isPaid ? (
                              <span style={{
                                display: 'inline-block',
                                padding: '3px 8px',
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 700,
                                background: 'rgba(46,125,50,0.1)',
                                color: '#2e7d32',
                              }}>
                                {labelForMethod(pp.paymentMethod)}
                              </span>
                            ) : (
                              <span style={{
                                display: 'inline-block',
                                padding: '3px 8px',
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 700,
                                background: 'rgba(198,40,40,0.1)',
                                color: '#c62828',
                              }}>
                                Chưa TT
                              </span>
                            )}
                          </td>
                          <td style={{
                            padding: '10px 14px',
                            textAlign: 'right',
                            fontSize: 14,
                            fontWeight: 800,
                            color: pp.totalAmount === 0 ? '#8a8aaa' : (pp.isPaid ? '#2e7d32' : '#c62828'),
                          }}>
                            {pp.totalAmount === 0 ? '0đ' : formatVND(pp.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{
                        background: '#fafafa',
                        borderTop: '2px solid #eee',
                        fontWeight: 700,
                        fontSize: 12,
                      }}>
                        <td colSpan={2} style={{ padding: '10px 12px', color: '#4a4a6a' }}>
                          Tổng ({teamPlayers.length} người)
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#1a1a2e' }}>
                          {formatVND(teamTotalField)}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#e65100' }}>
                          {teamTotalDrink > 0 ? formatVND(teamTotalDrink) : '—'}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#1976d2' }}>
                          {teamTotalVehicle > 0 ? formatVND(teamTotalVehicle) : '—'}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#bf360c' }}>
                          {teamTotalOther > 0 ? formatVND(teamTotalOther) : '—'}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center', color: '#2e7d32' }}>
                          {teamPaidCount}/{teamPlayers.length} đã TT
                        </td>
                        <td style={{ padding: '10px 14px', textAlign: 'right', fontSize: 15, fontWeight: 900, color: '#c62828' }}>
                          {formatVND(teamTotalAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            );
          })}

          {/* Team đối / Khách (nếu có record thanh toán) */}
          {(() => {
            const otherPlayers = playerPayments.filter(p => !teams.some(t => t.name === p.teamName));
            if (otherPlayers.length === 0) return null;
            const otherPaidCount = otherPlayers.filter(p => p.isPaid).length;

            return (
              <div style={{ marginBottom: 20 }}>
                <div style={{
                  fontSize: 13, fontWeight: 700, color: '#6a1b9a',
                  marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    🤝 Team đối / Khách ({otherPlayers.length} đội/người)
                    <span style={{ fontSize: 11, fontWeight: 600, color: '#6a1b9a' }}>
                      — Phí khách ngoài (Có thể quét QR thanh toán)
                    </span>
                  </div>
                  <span style={{ fontSize: 11, color: '#8a8aaa', fontWeight: 600 }}>
                    {otherPaidCount}/{otherPlayers.length} đã thanh toán
                  </span>
                </div>

                <div style={{
                  overflowX: 'auto',
                  borderRadius: 12,
                  border: '1px solid #eee',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.03)',
                  background: 'white',
                }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: '#f8f9fa', borderBottom: '2px solid #eee', color: '#8a8aaa', fontSize: 11, textAlign: 'left' }}>
                        <th style={{ padding: '10px 14px' }}>Tên</th>
                        <th style={{ padding: '10px 12px', textAlign: 'right' }}>Số tiền</th>
                        <th style={{ padding: '10px 12px', textAlign: 'center' }}>Trạng thái</th>
                        <th style={{ padding: '10px 12px', textAlign: 'center' }}>PTTT</th>
                        <th style={{ padding: '10px 12px', textAlign: 'center' }}>Hành động</th>
                      </tr>
                    </thead>
                    <tbody>
                      {otherPlayers.map(pp => (
                        <tr key={pp.id} style={{ borderBottom: '1px solid #f0f0f0', background: pp.isPaid ? 'rgba(46,125,50,0.02)' : '#fff' }}>
                          <td style={{ padding: '12px 14px', fontWeight: 700, color: '#1a1a2e' }}>
                            🤝 {pp.playerName}
                          </td>
                          <td style={{ padding: '12px 12px', textAlign: 'right', fontWeight: 800, color: pp.isPaid ? '#2e7d32' : '#c62828' }}>
                            {formatVND(pp.totalAmount)}
                          </td>
                          <td style={{ padding: '12px 12px', textAlign: 'center' }}>
                            <span style={{
                              display: 'inline-block', padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                              background: pp.isPaid ? 'rgba(46,125,50,0.1)' : 'rgba(198,40,40,0.1)',
                              color: pp.isPaid ? '#2e7d32' : '#c62828',
                            }}>
                              {pp.isPaid ? '✓ Đã TT' : 'Chưa TT'}
                            </span>
                          </td>
                          <td style={{ padding: '12px 12px', textAlign: 'center', fontSize: 12, color: '#666' }}>
                            {pp.isPaid ? labelForMethod(pp.paymentMethod) : '—'}
                          </td>
                          <td style={{ padding: '12px 12px', textAlign: 'center' }}>
                            <button
                              onClick={() => openPayModal(pp)}
                              style={{
                                padding: '6px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                                border: pp.isPaid ? '1px solid #ccc' : 'none',
                                background: pp.isPaid ? '#f5f5f5' : 'linear-gradient(135deg, #2e7d32, #43a047)',
                                color: pp.isPaid ? '#666' : '#fff',
                              }}
                            >
                              {pp.isPaid ? 'Bỏ xác nhận' : 'Xác nhận TT'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Auto Checkout Confirm Modal */}
      {showConfirmModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div style={{ background: 'var(--bg-primary, #fff)', borderRadius: '16px', width: '100%', maxWidth: '400px', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 10px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ padding: '20px', borderBottom: '1px solid var(--border-subtle, #eee)' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#c62828' }}>⚠️ Xác nhận Thu Tự Động</h3>
            </div>
            <div style={{ padding: '20px', fontSize: '14px', color: '#4a4a6a', lineHeight: '1.5' }}>
              App sẽ tự động quét toàn bộ danh sách chưa đóng tiền, trừ <b>&quot;Bóng&quot;</b> trong app đối với những người đã liên kết tài khoản và <b>đủ số dư</b>.<br/><br/>Bạn có chắc chắn muốn chạy công cụ này không?
            </div>
            <div style={{ padding: '20px', borderTop: '1px solid var(--border-subtle, #eee)', display: 'flex', gap: '12px' }}>
              <button 
                onClick={() => setShowConfirmModal(false)}
                style={{ flex: 1, padding: '12px', background: '#f5f5f5', border: '1px solid #ddd', borderRadius: '8px', fontWeight: 600, cursor: 'pointer', color: '#4a4a6a' }}
              >
                Hủy
              </button>
              <button 
                onClick={executeAutoCheckoutApp}
                style={{ flex: 1, padding: '12px', background: 'linear-gradient(135deg, #1976d2, #2196f3)', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', color: 'white' }}
              >
                Chắc chắn chạy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Action Modal */}
      {paymentModal && (
        <div
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1001, padding: '16px' }}
          onClick={() => setPaymentModal(null)}
        >
          <div
            style={{ background: '#fff', borderRadius: '20px', width: '100%', maxWidth: '380px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            {paymentModal.mode === 'pay' ? (
              <>
                {/* Header */}
                <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid #f0f0f0' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#8a8aaa', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>Xác nhận thanh toán</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#1a1a2e' }}>{paymentModal.pp.playerName}</div>
                  <div style={{ fontSize: 12, color: '#8a8aaa', marginTop: 2 }}>{paymentModal.pp.teamName}</div>
                </div>

                {/* Amount breakdown */}
                <div style={{ padding: '16px 24px', background: '#fafafa', borderBottom: '1px solid #f0f0f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 13, color: '#666' }}>Tiền sân</span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#1a1a2e' }}>{formatVND(paymentModal.pp.fieldAmount)}</span>
                  </div>
                  {paymentModal.pp.drinkAmount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, color: '#666' }}>Tiền nước</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#e65100' }}>{formatVND(paymentModal.pp.drinkAmount)}</span>
                    </div>
                  )}
                  {paymentModal.pp.vehicleAmount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, color: '#666' }}>Tiền xe</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#1976d2' }}>{formatVND(paymentModal.pp.vehicleAmount)}</span>
                    </div>
                  )}
                  {paymentModal.pp.otherAmount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: 13, color: '#666' }}>Chi phí khác</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#e65100' }}>{formatVND(paymentModal.pp.otherAmount)}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px dashed #e0e0e0', marginTop: 4 }}>
                    <span style={{ fontSize: 15, fontWeight: 700, color: '#1a1a2e' }}>Tổng cộng</span>
                    <span style={{ fontSize: 18, fontWeight: 900, color: '#c62828' }}>{formatVND(paymentModal.pp.totalAmount)}</span>
                  </div>
                </div>

                {/* Method selector */}
                <div style={{ padding: '16px 24px' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#4a4a6a', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }}>Phương thức thanh toán</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {[
                      { value: 'payos', label: '🏦 QR Ngân hàng', color: '#2e7d32', bg: 'rgba(46,125,50,0.07)' },
                      { value: 'app',   label: '⚽ App (Bóng)',      color: '#1976d2', bg: 'rgba(25,118,210,0.07)' },
                      { value: 'other', label: '💵 Khác / Tiền mặt', color: '#e65100', bg: 'rgba(230,81,0,0.07)' },
                    ].map(opt => (
                      <div
                        key={opt.value}
                        onClick={() => setPaymentModal(m => m ? { ...m, method: opt.value } : null)}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '12px 14px', borderRadius: 10, cursor: 'pointer',
                          border: `2px solid ${paymentModal.method === opt.value ? opt.color : '#e0e0e0'}`,
                          background: paymentModal.method === opt.value ? opt.bg : '#fff',
                          transition: 'all 0.15s',
                        }}
                      >
                        <span style={{ fontSize: 14, fontWeight: 600, color: paymentModal.method === opt.value ? opt.color : '#4a4a6a' }}>{opt.label}</span>
                        {paymentModal.method === opt.value && (
                          <span style={{ fontSize: 16, color: opt.color }}>✓</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                <div style={{ padding: '0 24px 20px', display: 'flex', gap: 10 }}>
                  <button
                    onClick={() => setPaymentModal(null)}
                    style={{ flex: 1, padding: '13px', background: '#f5f5f5', border: '1px solid #ddd', borderRadius: '10px', fontWeight: 600, cursor: 'pointer', color: '#4a4a6a', fontSize: 14 }}
                  >
                    Hủy
                  </button>
                  <button
                    onClick={confirmPaymentModal}
                    style={{ flex: 2, padding: '13px', background: 'linear-gradient(135deg, #2e7d32, #43a047)', border: 'none', borderRadius: '10px', fontWeight: 800, cursor: 'pointer', color: 'white', fontSize: 14 }}
                  >
                    ✓ Xác nhận đã thanh toán
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* Unpay header */}
                <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid #f0f0f0' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#c62828', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>⚠️ Bỏ xác nhận thanh toán</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#1a1a2e' }}>{paymentModal.pp.playerName}</div>
                  <div style={{ fontSize: 12, color: '#8a8aaa', marginTop: 2 }}>
                    Đã thanh toán qua: <b>{labelForMethod(paymentModal.pp.paymentMethod)}
                    </b> • {formatVND(paymentModal.pp.totalAmount)}
                  </div>
                </div>
                <div style={{ padding: '20px 24px', fontSize: 14, color: '#4a4a6a', lineHeight: 1.6 }}>
                  Bạn có chắc muốn <b style={{ color: '#c62828' }}>bỏ đánh dấu đã thanh toán</b> của cầu thủ này không?
                </div>
                <div style={{ padding: '0 24px 20px', display: 'flex', gap: 10 }}>
                  <button
                    onClick={() => setPaymentModal(null)}
                    style={{ flex: 1, padding: '13px', background: '#f5f5f5', border: '1px solid #ddd', borderRadius: '10px', fontWeight: 600, cursor: 'pointer', color: '#4a4a6a', fontSize: 14 }}
                  >
                    Giữ nguyên
                  </button>
                  <button
                    onClick={confirmPaymentModal}
                    style={{ flex: 2, padding: '13px', background: 'linear-gradient(135deg, #c62828, #e53935)', border: 'none', borderRadius: '10px', fontWeight: 800, cursor: 'pointer', color: 'white', fontSize: 14 }}
                  >
                    Bỏ thanh toán
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* UNIFIED SPLIT MONEY TABLE MODAL */}
      {showSplitModal && (() => {
        const rawFieldCost = parseInt(parseFormattedNumber(fieldCost)) || 0;
        const rawDrinkCost = parseInt(parseFormattedNumber(drinkCost)) || 0;
        const rawVehicleCost = parseInt(parseFormattedNumber(vehicleCost)) || 0;
        const rawGuestCost = parseInt(parseFormattedNumber(guestCost)) || 0;

        const numField = splitFieldPlayers.length;
        const numDrink = splitDrinkPlayers.length;
        const numVehicle = splitVehiclePlayers.length;

        const fieldPerPerson = numField > 0 ? Math.ceil(rawFieldCost / numField) : 0;
        const drinkPerPerson = numDrink > 0 ? Math.ceil(rawDrinkCost / numDrink) : 0;
        const vehiclePerPerson = rawVehicleCost; // Tiền xe là giá cố định / 1 người

        const allPlayers = matchInfo?.teams?.flatMap(t => t.players) || [];
        const allNames = allPlayers.map(p => p.name);

        const allFieldChecked = allNames.length > 0 && splitFieldPlayers.length === allNames.length;
        const allDrinkChecked = allNames.length > 0 && splitDrinkPlayers.length === allNames.length;
        const allVehicleChecked = allNames.length > 0 && splitVehiclePlayers.length === allNames.length;

        // Calculate totals for footer
        let sumOther = 0;
        for (const [pName, valStr] of Object.entries(otherCosts)) {
          sumOther += parseInt(parseFormattedNumber(valStr)) || 0;
        }
        const grandTotal = (numField * fieldPerPerson) + (numDrink * drinkPerPerson) + (numVehicle * vehiclePerPerson) + sumOther + rawGuestCost;

        return (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}>
            <div style={{
              background: '#fff',
              borderRadius: '20px',
              width: '100%',
              maxWidth: '860px',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.3)',
              maxHeight: '92vh',
              border: '1px solid rgba(0,0,0,0.08)',
            }}>
              {/* Modal Header */}
              <div style={{
                padding: '18px 24px',
                borderBottom: '1px solid #eee',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#fafafa',
              }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: 8 }}>
                    ⚽ Chia tiền trận đấu
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: 13, color: '#666' }}>
                    Tick chọn cột để chia đều tiền. Cột <b>Tiền Khác</b> nhập số tiền phát sinh riêng từng người.
                  </p>
                </div>
                <button
                  onClick={() => setShowSplitModal(false)}
                  style={{
                    background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888',
                    padding: '4px 8px', borderRadius: 6, lineHeight: 1,
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Quick Cost Inputs Bar */}
              <div style={{
                padding: '14px 24px',
                background: '#fff',
                borderBottom: '1px solid #eee',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: 12,
              }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 700, color: '#2e7d32', marginBottom: 4 }}>
                    <span>🏟️ TIỀN SÂN</span>
                    <span>{numField > 0 ? `${formatVND(fieldPerPerson)}/ng (${numField} ng)` : '0đ'}</span>
                  </div>
                  <input
                    style={{ ...inputStyle, padding: '8px 12px', fontSize: 14, fontWeight: 700, borderColor: '#2e7d32' }}
                    type="text"
                    inputMode="numeric"
                    placeholder="VD: 580.000"
                    value={fieldCost}
                    onChange={e => setFieldCost(formatNumberInput(e.target.value))}
                  />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 700, color: '#e65100', marginBottom: 4 }}>
                    <span>🍺 TIỀN NƯỚC</span>
                    <span>{numDrink > 0 ? `${formatVND(drinkPerPerson)}/ng (${numDrink} ng)` : '0đ'}</span>
                  </div>
                  <input
                    style={{ ...inputStyle, padding: '8px 12px', fontSize: 14, fontWeight: 700, borderColor: '#e65100' }}
                    type="text"
                    inputMode="numeric"
                    placeholder="VD: 160.000"
                    value={drinkCost}
                    onChange={e => setDrinkCost(formatNumberInput(e.target.value))}
                  />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 700, color: '#1976d2', marginBottom: 4 }}>
                    <span>🚗 TIỀN XE / NGƯỜI</span>
                    <span>{numVehicle > 0 ? `Tổng: ${formatVND(numVehicle * vehiclePerPerson)} (${numVehicle} ng)` : `${formatVND(vehiclePerPerson)}/ng`}</span>
                  </div>
                  <input
                    style={{ ...inputStyle, padding: '8px 12px', fontSize: 14, fontWeight: 700, borderColor: '#1976d2' }}
                    type="text"
                    inputMode="numeric"
                    placeholder="VD: 10.000"
                    value={vehicleCost}
                    onChange={e => setVehicleCost(formatNumberInput(e.target.value))}
                  />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 700, color: '#6a1b9a', marginBottom: 4 }}>
                    <span>🤝 TIỀN KHÁCH / TEAM ĐỐI</span>
                    <span>{rawGuestCost > 0 ? formatVND(rawGuestCost) : '0đ'}</span>
                  </div>
                  <input
                    style={{ ...inputStyle, padding: '8px 12px', fontSize: 14, fontWeight: 700, borderColor: '#6a1b9a' }}
                    type="text"
                    inputMode="numeric"
                    placeholder="VD: 300.000"
                    value={guestCost}
                    onChange={e => setGuestCost(formatNumberInput(e.target.value))}
                  />
                </div>
              </div>

              {/* Table Container */}
              <div style={{ flex: 1, overflowY: 'auto', overflowX: 'auto', padding: '0 20px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '700px' }}>
                  <thead>
                    <tr style={{
                      position: 'sticky', top: 0, zIndex: 3,
                      background: '#f8f9fa',
                      borderBottom: '2px solid #e2e8f0',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.02)',
                    }}>
                      {/* Cầu Thủ */}
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontSize: 12, fontWeight: 800, color: '#4a4a6a', minWidth: 150 }}>
                        <div>Cầu Thủ</div>
                        <div style={{ fontSize: 10, fontWeight: 500, color: '#888' }}>({allPlayers.length} người)</div>
                      </th>

                      {/* Tiền Sân */}
                      <th style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, fontWeight: 800, color: '#2e7d32', minWidth: 115 }}>
                        <div>Tiền Sân</div>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 11, fontWeight: 600, color: '#2e7d32', marginTop: 2 }}>
                          <input
                            type="checkbox"
                            checked={allFieldChecked}
                            onChange={toggleAllField}
                            style={{ cursor: 'pointer', accentColor: '#2e7d32' }}
                          />
                          <span>{allFieldChecked ? 'Tất cả' : `${numField} ng`}</span>
                        </label>
                      </th>

                      {/* Tiền Nước */}
                      <th style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, fontWeight: 800, color: '#e65100', minWidth: 115 }}>
                        <div>Tiền Nước</div>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 11, fontWeight: 600, color: '#e65100', marginTop: 2 }}>
                          <input
                            type="checkbox"
                            checked={allDrinkChecked}
                            onChange={toggleAllDrink}
                            style={{ cursor: 'pointer', accentColor: '#e65100' }}
                          />
                          <span>{allDrinkChecked ? 'Tất cả' : `${numDrink} ng`}</span>
                        </label>
                      </th>

                      {/* Tiền Xe */}
                      <th style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, fontWeight: 800, color: '#1976d2', minWidth: 115 }}>
                        <div>Tiền Xe</div>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 11, fontWeight: 600, color: '#1976d2', marginTop: 2 }}>
                          <input
                            type="checkbox"
                            checked={allVehicleChecked}
                            onChange={toggleAllVehicle}
                            style={{ cursor: 'pointer', accentColor: '#1976d2' }}
                          />
                          <span>{allVehicleChecked ? 'Tất cả' : `${numVehicle} ng`}</span>
                        </label>
                      </th>

                      {/* Tiền Khác */}
                      <th style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, fontWeight: 800, color: '#7b1fa2', minWidth: 125 }}>
                        <div>Tiền Khác</div>
                        <div style={{ fontSize: 10, fontWeight: 500, color: '#888' }}>Nhập số tiền</div>
                      </th>

                      {/* Tổng */}
                      <th style={{ padding: '12px 14px', textAlign: 'right', fontSize: 12, fontWeight: 800, color: '#c62828', minWidth: 115 }}>
                        <div>Tổng</div>
                        <div style={{ fontSize: 10, fontWeight: 500, color: '#888' }}>Phải trả</div>
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {(matchInfo?.teams || []).map((team) => (
                      team.players.map((p) => {
                        const hasField = splitFieldPlayers.includes(p.name);
                        const hasDrink = splitDrinkPlayers.includes(p.name);
                        const hasVehicle = splitVehiclePlayers.includes(p.name);
                        const pOther = parseInt(parseFormattedNumber(otherCosts[p.name] || '')) || 0;

                        const pField = hasField ? fieldPerPerson : 0;
                        const pDrink = hasDrink ? drinkPerPerson : 0;
                        const pVehicle = hasVehicle ? vehiclePerPerson : 0;
                        const rowTotal = pField + pDrink + pVehicle + pOther;

                        return (
                          <tr
                            key={p.name}
                            style={{
                              borderBottom: '1px solid #f0f0f0',
                              background: rowTotal === 0 ? 'rgba(0,0,0,0.02)' : 'white',
                              transition: 'background 0.15s',
                            }}
                          >
                            {/* Cầu Thủ */}
                            <td style={{ padding: '12px 14px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{
                                  fontSize: 14,
                                  fontWeight: 700,
                                  color: rowTotal === 0 ? '#888' : '#1a1a2e',
                                  textDecoration: rowTotal === 0 ? 'line-through' : 'none',
                                }}>
                                  {p.name}
                                </span>
                                {matchInfo && matchInfo.teams.length > 1 && (
                                  <span style={{
                                    fontSize: 10,
                                    fontWeight: 700,
                                    padding: '2px 6px',
                                    borderRadius: 4,
                                    background: team.name === 'HOME' ? '#e3f2fd' : team.name === 'AWAY' ? '#fff3e0' : '#f5f5f5',
                                    color: team.name === 'HOME' ? '#1565c0' : team.name === 'AWAY' ? '#e65100' : '#666',
                                  }}>
                                    {team.name}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Tiền Sân */}
                            <td style={{ padding: '10px', textAlign: 'center' }}>
                              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer' }}>
                                <input
                                  type="checkbox"
                                  checked={hasField}
                                  onChange={() => togglePlayerField(p.name)}
                                  style={{ width: 19, height: 19, cursor: 'pointer', accentColor: '#2e7d32' }}
                                />
                                <span style={{ fontSize: 11, fontWeight: hasField ? 700 : 400, color: hasField ? '#2e7d32' : '#bbb' }}>
                                  {hasField ? formatVND(fieldPerPerson) : '0đ'}
                                </span>
                              </label>
                            </td>

                            {/* Tiền Nước */}
                            <td style={{ padding: '10px', textAlign: 'center' }}>
                              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer' }}>
                                <input
                                  type="checkbox"
                                  checked={hasDrink}
                                  onChange={() => togglePlayerDrink(p.name)}
                                  style={{ width: 19, height: 19, cursor: 'pointer', accentColor: '#e65100' }}
                                />
                                <span style={{ fontSize: 11, fontWeight: hasDrink ? 700 : 400, color: hasDrink ? '#e65100' : '#bbb' }}>
                                  {hasDrink ? formatVND(drinkPerPerson) : '0đ'}
                                </span>
                              </label>
                            </td>

                            {/* Tiền Xe */}
                            <td style={{ padding: '10px', textAlign: 'center' }}>
                              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer' }}>
                                <input
                                  type="checkbox"
                                  checked={hasVehicle}
                                  onChange={() => togglePlayerVehicle(p.name)}
                                  style={{ width: 19, height: 19, cursor: 'pointer', accentColor: '#1976d2' }}
                                />
                                <span style={{ fontSize: 11, fontWeight: hasVehicle ? 700 : 400, color: hasVehicle ? '#1976d2' : '#bbb' }}>
                                  {hasVehicle ? formatVND(vehiclePerPerson) : '0đ'}
                                </span>
                              </label>
                            </td>

                            {/* Tiền Khác */}
                            <td style={{ padding: '10px', textAlign: 'center' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  placeholder="0"
                                  value={otherCosts[p.name] || ''}
                                  onChange={(e) => {
                                    const val = formatNumberInput(e.target.value);
                                    setOtherCosts(prev => ({ ...prev, [p.name]: val }));
                                  }}
                                  style={{
                                    width: 85,
                                    padding: '5px 8px',
                                    borderRadius: 6,
                                    border: (otherCosts[p.name] && otherCosts[p.name] !== '0') ? '1.5px solid #7b1fa2' : '1px solid #ddd',
                                    background: (otherCosts[p.name] && otherCosts[p.name] !== '0') ? '#faf5ff' : '#fff',
                                    fontSize: 13,
                                    fontWeight: 700,
                                    textAlign: 'right',
                                    color: '#7b1fa2',
                                    outline: 'none',
                                    boxSizing: 'border-box',
                                  }}
                                />
                                <span style={{ fontSize: 11, fontWeight: 700, color: '#7b1fa2' }}>đ</span>
                              </div>
                            </td>

                            {/* Tổng */}
                            <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                              <div style={{
                                fontSize: 14,
                                fontWeight: 800,
                                color: rowTotal === 0 ? '#8a8aaa' : '#c62828',
                              }}>
                                {formatVND(rowTotal)}
                              </div>
                              {rowTotal === 0 && (
                                <div style={{ fontSize: 10, fontWeight: 700, color: '#2e7d32' }}>
                                  Miễn phí
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ))}
                    {rawGuestCost > 0 && (
                      <tr style={{ background: 'rgba(106, 27, 154, 0.04)', borderBottom: '1px solid #eee' }}>
                        <td style={{ padding: '12px 14px', fontSize: 13, fontWeight: 700, color: '#6a1b9a' }}>
                          🤝 Team đối (Khách)
                        </td>
                        <td colSpan={4} style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, color: '#6a1b9a', fontStyle: 'italic' }}>
                          Phí team đối / khách (Tự động tạo record QR thanh toán)
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'right', fontSize: 14, fontWeight: 800, color: '#6a1b9a' }}>
                          {formatVND(rawGuestCost)}
                        </td>
                      </tr>
                    )}
                  </tbody>

                  {/* Table Footer Summary */}
                  <tfoot>
                    <tr style={{
                      background: '#f8f9fa',
                      borderTop: '2px solid #ddd',
                      fontWeight: 800,
                    }}>
                      <td style={{ padding: '12px 14px', fontSize: 13, color: '#1a1a2e' }}>
                        Tổng cộng ({allPlayers.length} người)
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, color: '#2e7d32' }}>
                        <div>{formatVND(numField * fieldPerPerson)}</div>
                        <div style={{ fontSize: 10, fontWeight: 500, color: '#666' }}>({numField} người)</div>
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, color: '#e65100' }}>
                        <div>{formatVND(numDrink * drinkPerPerson)}</div>
                        <div style={{ fontSize: 10, fontWeight: 500, color: '#666' }}>({numDrink} người)</div>
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, color: '#1976d2' }}>
                        <div>{formatVND(numVehicle * vehiclePerPerson)}</div>
                        <div style={{ fontSize: 10, fontWeight: 500, color: '#666' }}>({numVehicle} người)</div>
                      </td>
                      <td style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, color: '#7b1fa2' }}>
                        {formatVND(sumOther)}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right', fontSize: 15, color: '#c62828', fontWeight: 900 }}>
                        {formatVND(grandTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Modal Action Buttons */}
              <div style={{
                padding: '16px 24px',
                borderTop: '1px solid #eee',
                display: 'flex',
                gap: 12,
                background: '#fafafa',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}>
                <div style={{ fontSize: 12, color: '#666' }}>
                  Tổng thực thu: <b style={{ color: '#c62828', fontSize: 14 }}>{formatVND(grandTotal)}</b>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    onClick={() => setShowSplitModal(false)}
                    disabled={saving}
                    style={{
                      padding: '10px 20px',
                      background: '#fff',
                      border: '1px solid #ddd',
                      borderRadius: 10,
                      fontWeight: 600,
                      cursor: 'pointer',
                      color: '#4a4a6a',
                      fontSize: 13,
                    }}
                  >
                    Hủy
                  </button>
                  <button
                    onClick={executeSaveFromModal}
                    disabled={saving}
                    style={{
                      padding: '10px 24px',
                      background: 'linear-gradient(135deg, #1976d2, #2196f3)',
                      border: 'none',
                      borderRadius: 10,
                      fontWeight: 700,
                      cursor: saving ? 'not-allowed' : 'pointer',
                      color: 'white',
                      fontSize: 13,
                      boxShadow: '0 4px 12px rgba(25,118,210,0.3)',
                      opacity: saving ? 0.7 : 1,
                    }}
                  >
                    {saving ? '⏳ Đang lưu...' : 'Đồng ý & Tính toán'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL CONFIRM CHỐT THANH TOÁN */}
      {showFinalCheckoutModal && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0, 0, 0, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 9999,
          padding: '16px',
        }}>
          <div style={{
            background: 'white',
            borderRadius: '20px',
            padding: '24px',
            maxWidth: '460px',
            width: '100%',
            boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
            border: '1px solid rgba(198,40,40,0.15)',
          }}>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '18px', fontWeight: 800, color: '#1a1a2e', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>📣</span> Xác nhận Chốt Thanh Toán
            </h3>

            <p style={{ fontSize: '13px', color: '#555', marginBottom: '16px', lineHeight: 1.5 }}>
              Vui lòng kiểm tra và cập nhật <b>Tỉ số trận đấu</b> bên dưới trước khi chốt thanh toán & gửi thông báo cho các cầu thủ.
            </p>

            {/* SCORE INPUTS INSIDE MODAL */}
            <div style={{
              background: '#fffafa',
              borderRadius: '14px',
              padding: '14px 16px',
              marginBottom: '16px',
              border: '1px solid rgba(198,40,40,0.15)',
            }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#c62828', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                ⚽ Tỉ số trận đấu (Cập nhật trực tiếp)
              </div>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' }}>
                {Object.keys(scores).map((teamName) => (
                  <div key={teamName} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: '#333' }}>{teamName}:</span>
                    <input
                      type="number"
                      min="0"
                      value={scores[teamName] ?? 0}
                      onChange={(e) => {
                        const val = parseInt(e.target.value) || 0;
                        const nextScores = { ...scores, [teamName]: val };
                        setScores(nextScores);
                        setLosingTeams(computeLosingTeams(nextScores));
                      }}
                      style={{
                        width: '55px',
                        padding: '6px',
                        textAlign: 'center',
                        borderRadius: '8px',
                        border: '1.5px solid #c62828',
                        fontSize: '16px',
                        fontWeight: 800,
                        background: 'white',
                        outline: 'none',
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* NOTE INPUT */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, color: '#333', display: 'block', marginBottom: '6px' }}>
                📝 Ghi chú (Note) - <i>nếu có</i>
              </label>
              <textarea
                rows={2}
                value={checkoutNote}
                onChange={(e) => setCheckoutNote(e.target.value)}
                placeholder="Nhập ghi chú gửi kèm nếu có..."
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #ddd',
                  fontSize: '13px',
                  outline: 'none',
                  boxSizing: 'border-box',
                  resize: 'vertical',
                  fontFamily: 'inherit',
                }}
              />
            </div>

            {/* PREVIEW NỘI DUNG GỬI TELEGRAM */}
            {summary && (() => {
              const modalRawFieldCost = parseInt(parseFormattedNumber(fieldCost)) || summary?.matchPayment?.fieldCost || 0;
              const modalRawDrinkCost = parseInt(parseFormattedNumber(drinkCost)) || summary?.matchPayment?.drinkCost || 0;
              const modalRawGuestCost = parseInt(parseFormattedNumber(guestCost)) || summary?.playerPayments?.find(p => p.playerName === 'Team đối' || p.teamName === 'Team đối')?.totalAmount || 0;
              const modalTotalOtherCost = Object.values(otherCosts).reduce((s, v) => s + (parseInt(parseFormattedNumber(v)) || 0), 0)
                || (summary?.playerPayments ? summary.playerPayments.reduce((s, p) => s + (p.otherAmount || 0), 0) : 0)
                || (summary?.matchPayment?.otherCosts ? Object.values(summary.matchPayment.otherCosts).reduce((s, v) => s + v, 0) : 0);

              const modalTotalVehicleCost = (summary?.playerPayments && summary.playerPayments.length > 0)
                ? summary.playerPayments.reduce((s, p) => s + (p.vehicleAmount || 0), 0)
                : (splitVehiclePlayers.length * (parseInt(parseFormattedNumber(vehicleCost)) || 0));

              const modalTotalCost = (modalRawFieldCost + modalTotalVehicleCost + modalRawDrinkCost + modalTotalOtherCost + modalRawGuestCost) > 0
                ? (modalRawFieldCost + modalTotalVehicleCost + modalRawDrinkCost + modalTotalOtherCost + modalRawGuestCost)
                : (summary?.playerPayments?.reduce((s, p) => s + p.totalAmount, 0) || 0);

              const isOther = (m: string) => {
                const clean = (m || '').replace(/[\[\]]/g, '').trim().toLowerCase();
                return clean.includes('other') || clean.includes('tiền mặt') || clean === 'manual' || clean === 'thủ công';
              };

              const modalOtherAmount = (summary?.playerPayments || [])
                .filter(p => p.isPaid && isOther(p.paymentMethod))
                .reduce((s, p) => s + p.totalAmount, 0);

              const modalRemaining = modalTotalCost - modalOtherAmount;

              return (
                <div style={{
                  background: '#f8f9fa',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  marginBottom: '20px',
                  fontSize: '12.5px',
                  color: '#444',
                  lineHeight: 1.6,
                  border: '1px solid #eee',
                }}>
                  <div style={{ fontWeight: 700, color: '#1a1a2e', marginBottom: 6, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>📢</span> Preview nội dung gửi Telegram:
                  </div>
                  <div style={{ background: '#fff', border: '1px dashed #ddd', borderRadius: '8px', padding: '10px 12px', fontFamily: 'monospace, sans-serif' }}>
                    <div>Sân: {formatVND(modalRawFieldCost)}</div>
                    <div>Gửi xe: {formatVND(modalTotalVehicleCost)}</div>
                    <div>Nước: {formatVND(modalRawDrinkCost)}</div>
                    <div>Khác: {formatVND(modalTotalOtherCost)}</div>
                    {modalRawGuestCost > 0 && <div>Team đối: {formatVND(modalRawGuestCost)}</div>}
                    <div style={{ color: '#aaa', margin: '3px 0' }}>----------------------------------------------</div>
                    <div><b>Tổng cộng: {formatVND(modalTotalCost)}</b></div>
                    <div>Khác/Tiền Mặt: {formatVND(modalOtherAmount)}</div>
                    <div style={{ color: '#aaa', margin: '3px 0' }}>----------------------------------------------</div>
                    <div style={{ color: '#2e7d32', fontWeight: 800 }}>Còn lại: {formatVND(modalRemaining)}</div>
                    {checkoutNote.trim() && (
                      <div style={{ color: '#1565c0', fontStyle: 'italic', marginTop: 4 }}>Note: {checkoutNote.trim()}</div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* MODAL ACTIONS */}
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setShowFinalCheckoutModal(false)}
                disabled={sendingNoti}
                style={{
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: '1px solid #ccc',
                  background: '#f5f5f5',
                  color: '#555',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ✕ Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowFinalCheckoutModal(false);
                  await handleSendNotification();
                }}
                disabled={sendingNoti}
                style={{
                  padding: '10px 20px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #6a1b9a, #8e24aa)',
                  color: 'white',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(106,27,154,0.3)',
                }}
              >
                {sendingNoti ? '⏳ Đang gửi...' : '📣 Xác nhận & Chốt'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ========== STYLES ========== */

const cardStyle: React.CSSProperties = {
  background: 'white', borderRadius: '14px', padding: '20px 24px',
  border: '1px solid rgba(198,40,40,0.1)',
  boxShadow: '0 2px 8px rgba(198,40,40,0.05)',
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: '15px', fontWeight: 700, color: '#c62828', margin: 0,
};

const labelStyle: React.CSSProperties = {
  fontSize: '11px', fontWeight: 600, color: '#4a4a6a',
  display: 'block', marginBottom: '4px', textTransform: 'uppercase',
  letterSpacing: '0.5px',
};

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 14px', borderRadius: '10px',
  border: '1.5px solid rgba(198,40,40,0.15)', background: '#fffafa',
  fontSize: '14px', fontFamily: 'Chiron GoRound TC, sans-serif', outline: 'none',
  color: '#1a1a2e', transition: 'border-color 0.2s',
  boxSizing: 'border-box',
};

const btnBase: React.CSSProperties = {
  padding: '8px 16px', borderRadius: '8px', border: 'none',
  fontSize: '13px', fontWeight: 600, fontFamily: 'Chiron GoRound TC, sans-serif',
  cursor: 'pointer', transition: 'all 0.15s', whiteSpace: 'nowrap',
};

const btnPrimary: React.CSSProperties = {
  ...btnBase,
  padding: '10px 24px', borderRadius: '10px',
  background: 'linear-gradient(135deg, #e53935, #ef5350)',
  color: 'white', fontSize: '14px',
};
