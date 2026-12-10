// 固定の AI 提案データ（LLM 呼び出しは行わない）
// target  : 実際に置換する最小の語句
// context : 対象を 1 件に絞り込むための前後の文脈（target を含む）
export const SUGGESTIONS = [
  { id: 's1', title: '誤記の修正', target: 'here in after', context: 'here in after referred', replacement: 'hereinafter', reason: '「hereinafter」の誤記' },
  { id: 's2', title: '代名詞を法人向けに修正', target: 'his', context: 'transfer all his legal', replacement: 'its', reason: 'Vendor（ABC Widgets, Inc.）は法人のため' },
  { id: 's3', title: '代名詞を法人向けに修正', target: 'he has', context: 'represents that he has', replacement: 'it has', reason: 'Vendor は法人のため' },
  { id: 's4', title: '定冠詞と用語の統一', target: 'Bank may off-set', context: 'agrees that Bank may off-set', replacement: 'the Bank may set off', reason: '他の条項に合わせ「the Bank」に統一。「set off」が一般的な表記' },
  { id: 's5', title: '定冠詞の統一', target: 'Bank shall have', context: 'agrees that Bank shall have', replacement: 'the Bank shall have', reason: '他の条項に合わせ「the Bank」に統一' },
  { id: 's6', title: '文言の明確化', target: 'free from defects', context: 'free from defects whatsoever', replacement: 'free from any defects', reason: '保証範囲を明確にする' },
];
