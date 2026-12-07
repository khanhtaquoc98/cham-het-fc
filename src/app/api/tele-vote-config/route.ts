import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { TeleVoteConfig } from '@/types/match';

export const dynamic = 'force-dynamic';

export const DEFAULT_VOTE_CONFIG: TeleVoteConfig = {
  chat_id: "-1001505319885",
  is_anonymous: false,
  message_id: 218583,
  options: ["0", "+1", "+2", "+3", "+4"],
  poll_id: "542318491024",
  thread_id: "61897",
  title: "16/7 - 19h30 - Deadline 12h 14/7",
  show_vote: true,
  provider: 'internal'
};

const VOTE_CONFIG_KEY = 'config_vote_tele';
const THIRD_PARTY_API_URL = 'https://api-production-6834.up.railway.app/api/bot-storage';

function parseBenchNames(benchData: any): string[] {
  if (!Array.isArray(benchData)) return [];
  const names: string[] = [];
  for (const item of benchData) {
    if (!item) continue;
    let name = '';
    if (Array.isArray(item)) {
      const val = item[1];
      if (typeof val === 'string') {
        name = val;
      } else if (val && typeof val === 'object' && typeof val.name === 'string') {
        name = val.name;
      } else if (typeof item[0] === 'string') {
        name = item[0];
      }
    } else if (typeof item === 'object' && typeof item.name === 'string') {
      name = item.name;
    } else if (typeof item === 'string') {
      name = item;
    }

    if (name && name.trim()) {
      names.push(name.trim());
    }
  }
  return names;
}

async function fetchThirdPartyData() {
  try {
    const res = await fetch(THIRD_PARTY_API_URL, {
      method: 'GET',
      headers: {
        'accept': 'application/json, text/plain, */*',
      },
      cache: 'no-store'
    });

    if (!res.ok) {
      console.error('Third-party vote API error status:', res.status);
      return null;
    }

    const data = await res.json();
    return data || null;
  } catch (err) {
    console.error('Error fetching third-party vote API:', err);
    return null;
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const pollId = searchParams.get('poll_id');

    // 1. Get saved config from app_settings first to read provider & show_vote
    let savedConfig: TeleVoteConfig = { ...DEFAULT_VOTE_CONFIG };
    const { data: dbData } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', VOTE_CONFIG_KEY)
      .single();

    if (dbData?.value) {
      try {
        const parsed = JSON.parse(dbData.value);
        savedConfig = { ...DEFAULT_VOTE_CONFIG, ...parsed };
      } catch (e) {
        console.error('Error parsing config_vote_tele:', e);
      }
    }

    const requestedProvider = searchParams.get('provider');
    const isThirdParty = requestedProvider ? (requestedProvider === 'third_party') : (savedConfig.provider === 'third_party');

    if (action === 'third_party_teams') {
      const thirdPartyData = await fetchThirdPartyData();
      if (thirdPartyData) {
        return NextResponse.json({
          ok: true,
          teamA: thirdPartyData.teamA || [],
          teamB: thirdPartyData.teamB || [],
          team3A: thirdPartyData.team3A || [],
          team3B: thirdPartyData.team3B || [],
          team3C: thirdPartyData.team3C || [],
          bench: thirdPartyData.bench || []
        });
      }
      return NextResponse.json({ ok: false, teamA: [], teamB: [], team3A: [], team3B: [], team3C: [], bench: [] });
    }

    // Handle fetching voters
    if (action === 'voters') {
      let teleVoters: { user_name: string; option_ids: number[] | string; choice?: string; platform?: string }[] = [];
      let absentVoters: { user_name: string; option_ids: number[] | string; choice?: string; platform?: string }[] = [];
      let rawActiveVote: any = null;

      if (isThirdParty) {
        const thirdPartyData = await fetchThirdPartyData();
        if (thirdPartyData) {
          rawActiveVote = thirdPartyData.activeVote || null;
          const activeVote = thirdPartyData.activeVote;

          if (activeVote && activeVote.votes && typeof activeVote.votes === 'object' && Object.keys(activeVote.votes).length > 0) {
            Object.values(activeVote.votes).forEach((v: any) => {
              const opts = Array.isArray(v.options) ? v.options : [];
              const isAbsent = opts.includes(0) || opts.includes('0') || v.choice === '0' || v.optionIndex === 0;
              const voterObj = {
                user_name: v.name || 'Unknown',
                option_ids: opts,
                choice: v.choice,
                platform: v.platform
              };
              if (isAbsent) {
                absentVoters.push(voterObj);
              } else {
                teleVoters.push(voterObj);
              }
            });
          } else {
            const benchNames = parseBenchNames(thirdPartyData.bench);
            if (benchNames.length > 0) {
              teleVoters = benchNames.map(name => ({
                user_name: name,
                option_ids: [1]
              }));
            }
          }
        }
      } else {
        let query = supabase.from('poll_answers').select('*');
        if (pollId) {
          query = query.eq('poll_id', pollId);
        }
        const { data: voters } = await query.order('updated_at', { ascending: false });
        (voters || []).forEach((v: any) => {
          let optionIds: number[] = [];
          if (Array.isArray(v.option_ids)) optionIds = v.option_ids;
          else if (typeof v.option_ids === 'string') {
            try { optionIds = JSON.parse(v.option_ids); } catch (e) {}
          }
          const mainOptIndex = optionIds[0] ?? 1;
          if (mainOptIndex === 0) {
            absentVoters.push(v);
          } else {
            teleVoters.push(v);
          }
        });
      }

      const appVoters: string[] = Array.isArray(savedConfig.custom_voters) ? savedConfig.custom_voters : [];

      const mergedVoters = [
        ...teleVoters,
        ...appVoters.map(name => ({
          user_name: name,
          option_ids: [1],
          is_app: true
        }))
      ];

      return NextResponse.json({
        teleVoters,
        appVoters,
        voters: mergedVoters,
        absentVoters,
        activeVote: rawActiveVote
      });
    }

    // Handle fetching vote config
    if (isThirdParty) {
      const thirdPartyData = await fetchThirdPartyData();
      if (thirdPartyData) {
        const activeVote = thirdPartyData.activeVote;
        const benchNames = parseBenchNames(thirdPartyData.bench);

        let totalSum = 0;
        if (activeVote && activeVote.votes && typeof activeVote.votes === 'object' && Object.keys(activeVote.votes).length > 0) {
          Object.values(activeVote.votes).forEach((v: any) => {
            const opts = Array.isArray(v.options) ? v.options : [];
            opts.forEach((num: any) => {
              const val = Number(num) || 0;
              if (val > 0) totalSum += val;
            });
          });
        } else if (benchNames.length > 0) {
          totalSum = benchNames.length;
        }

        const configFromThirdParty: TeleVoteConfig = {
          chat_id: String(activeVote?.chatId ?? savedConfig.chat_id ?? DEFAULT_VOTE_CONFIG.chat_id),
          is_anonymous: false,
          message_id: Number(activeVote?.messageId ?? savedConfig.message_id ?? DEFAULT_VOTE_CONFIG.message_id),
          options: Array.isArray(activeVote?.options) ? activeVote.options : savedConfig.options,
          poll_id: String(activeVote?.id ?? savedConfig.poll_id ?? ''),
          thread_id: String(savedConfig.thread_id || DEFAULT_VOTE_CONFIG.thread_id),
          title: activeVote?.question || savedConfig.title || DEFAULT_VOTE_CONFIG.title,
          show_vote: savedConfig.show_vote ?? true,
          provider: 'third_party',
          total_voters: totalSum,
          custom_voters: savedConfig.custom_voters,
          activeVote: activeVote || null
        };
        return NextResponse.json({ data: configFromThirdParty });
      }
      // API bên thứ ba lỗi -> không trả activeVote / total_voters cũ đã lưu trong DB
      return NextResponse.json({ data: { ...savedConfig, activeVote: null, total_voters: 0 } });
    }


    // Option 1: Internal logic - read latest poll from `polls` table
    const { data: latestPoll } = await supabase
      .from('polls')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestPoll) {
      const configFromPolls: TeleVoteConfig = {
        chat_id: String(latestPoll.chat_id || savedConfig.chat_id || DEFAULT_VOTE_CONFIG.chat_id),
        is_anonymous: Boolean(latestPoll.is_anonymous),
        message_id: Number(latestPoll.message_id || savedConfig.message_id || DEFAULT_VOTE_CONFIG.message_id),
        options: Array.isArray(latestPoll.options)
          ? latestPoll.options
          : typeof latestPoll.options === 'string'
            ? JSON.parse(latestPoll.options)
            : savedConfig.options,
        poll_id: String(latestPoll.poll_id || savedConfig.poll_id || ''),
        thread_id: String(latestPoll.thread_id || savedConfig.thread_id || DEFAULT_VOTE_CONFIG.thread_id),
        title: latestPoll.title || savedConfig.title || DEFAULT_VOTE_CONFIG.title,
        show_vote: savedConfig.show_vote ?? true,
        provider: 'internal',
        custom_voters: savedConfig.custom_voters
      };
      return NextResponse.json({ data: configFromPolls });
    }

    return NextResponse.json({ data: savedConfig });
  } catch (err) {
    console.error('Error in GET tele-vote-config:', err);
    return NextResponse.json({ data: DEFAULT_VOTE_CONFIG });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = body.action;

    let savedConfig: TeleVoteConfig = { ...DEFAULT_VOTE_CONFIG };
    const { data: dbData } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', VOTE_CONFIG_KEY)
      .single();

    if (dbData?.value) {
      try {
        savedConfig = { ...DEFAULT_VOTE_CONFIG, ...JSON.parse(dbData.value) };
      } catch (e) {}
    }

    if (action === 'save_voters') {
      const voters: string[] = Array.isArray(body.voters) ? body.voters : [];
      savedConfig.custom_voters = voters;
      const { error } = await supabase.from('app_settings').upsert(
        {
          key: VOTE_CONFIG_KEY,
          value: JSON.stringify(savedConfig),
          updated_at: new Date().toISOString()
        },
        { onConflict: 'key' }
      );
      if (error) {
        return NextResponse.json({ error: String(error) }, { status: 500 });
      }
      return NextResponse.json({ ok: true, voters, data: savedConfig });
    }

    if (action === 'clear_voters') {
      savedConfig.custom_voters = [];
      const { error } = await supabase.from('app_settings').upsert(
        {
          key: VOTE_CONFIG_KEY,
          value: JSON.stringify(savedConfig),
          updated_at: new Date().toISOString()
        },
        { onConflict: 'key' }
      );
      if (error) {
        return NextResponse.json({ error: String(error) }, { status: 500 });
      }
      return NextResponse.json({ ok: true, voters: [], data: savedConfig });
    }

    const config: TeleVoteConfig = body.config || DEFAULT_VOTE_CONFIG;
    if (savedConfig.custom_voters && !config.custom_voters) {
      config.custom_voters = savedConfig.custom_voters;
    }

    let telegramSent = false;
    let telegramError: string | null = null;

    if (action === 'create') {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      if (botToken && config.chat_id) {
        try {
          const payload: Record<string, unknown> = {
            chat_id: config.chat_id,
            question: config.title || 'Vote tham gia bóng đá',
            options: config.options && config.options.length > 0 ? config.options : ["0", "+1", "+2", "+3", "+4"],
            is_anonymous: config.is_anonymous ?? false,
          };

          if (config.thread_id) {
            payload.message_thread_id = Number(config.thread_id);
          }

          const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPoll`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const result = await res.json();

          if (result.ok && result.result) {
            telegramSent = true;
            config.poll_id = String(result.result.poll?.id || config.poll_id);
            config.message_id = result.result.message_id || config.message_id;
          } else {
            telegramError = result.description || 'Không thể tạo vote qua Telegram Bot API';
          }
        } catch (err) {
          telegramError = String(err);
        }
      }
    }

    // 1. Upsert into new `polls` table if poll_id is present AND provider is internal (not third_party)
    if (config.poll_id && config.provider !== 'third_party') {
      await supabase.from('polls').upsert(
        {
          poll_id: String(config.poll_id),
          message_id: config.message_id ? Number(config.message_id) : null,
          chat_id: config.chat_id ? Number(config.chat_id) : null,
          thread_id: config.thread_id ? Number(config.thread_id) : null,
          title: config.title || '',
          options: config.options || ["0", "+1", "+2", "+3", "+4"],
          is_anonymous: config.is_anonymous ?? false,
          created_at: new Date().toISOString(),
        },
        { onConflict: 'poll_id' }
      );
    }


    // 2. Also save to app_settings for backwards compatibility
    const { error } = await supabase.from('app_settings').upsert(
      {
        key: VOTE_CONFIG_KEY,
        value: JSON.stringify(config),
        updated_at: new Date().toISOString()
      },
      { onConflict: 'key' }
    );

    if (error) {
      return NextResponse.json({ error: String(error) }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      data: config,
      telegramSent,
      telegramError
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

