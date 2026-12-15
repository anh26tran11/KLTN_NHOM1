import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

export const EMBEDDING_MODEL = 'gemini-embedding-001';
export const EMBEDDING_DIMENSIONS = 768;
export const DEFAULT_VECTOR_SEARCH_TIMEOUT_MS = 3500;
const DEFAULT_SYNC_TIMEOUT_MS = 5000;

let genAIClient = null;
let supabaseClient = null;

export function isVectorConfigured() {
    const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
    const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
    const supabaseKey = (
        process.env.SUPABASE_SECRET_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        ''
    ).trim();
    return Boolean(geminiKey && supabaseUrl && supabaseKey);
}

function withTimeout(promise, timeoutMs, label) {
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const err = new Error(`${label} quá thời gian (${timeoutMs}ms)`);
            err.code = 'VECTOR_TIMEOUT';
            reject(err);
        }, timeoutMs);
    });
    // Tránh unhandledRejection nếu promise gốc lỗi sau khi đã hết timeout
    promise.catch(() => {});
    return Promise.race([promise, timeoutPromise]).finally(() => {
        if (timer) clearTimeout(timer);
    });
}

function getGenAI() {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
        throw new Error('Thiếu biến môi trường GEMINI_API_KEY');
    }
    if (!genAIClient) {
        genAIClient = new GoogleGenAI({ apiKey });
    }
    return genAIClient;
}

function getSupabase() {
    const url = (process.env.SUPABASE_URL || '').trim();
    const key = (
        process.env.SUPABASE_SECRET_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        ''
    ).trim();
    if (!url || !key) {
        throw new Error(
            'Thiếu biến môi trường SUPABASE_URL hoặc SUPABASE_SECRET_KEY'
        );
    }
    if (!supabaseClient) {
        supabaseClient = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false },
        });
    }
    return supabaseClient;
}

// Chuẩn hóa L2 vì gemini-embedding-001 cắt chiều < 3072 không tự chuẩn hóa
export function normalizeVector(vec) {
    if (!Array.isArray(vec) || vec.length === 0) {
        throw new Error('Vector embedding không hợp lệ');
    }
    const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
    return norm === 0 ? vec.slice() : vec.map((v) => v / norm);
}

export async function createEmbedding(text, taskType = 'RETRIEVAL_DOCUMENT') {
    const cleanText = typeof text === 'string' ? text.trim() : '';
    if (!cleanText) {
        throw new Error('Nội dung cần tạo embedding không được để trống');
    }

    const res = await getGenAI().models.embedContent({
        model: EMBEDDING_MODEL,
        contents: cleanText,
        config: {
            taskType,
            outputDimensionality: EMBEDDING_DIMENSIONS,
        },
    });

    const values = res?.embeddings?.[0]?.values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
            `Gemini trả về vector không hợp lệ (nhận ${values?.length ?? 0} chiều, cần ${EMBEDDING_DIMENSIONS})`
        );
    }

    return normalizeVector(values);
}

export async function saveDocument(content, metadata = {}) {
    const cleanContent = typeof content === 'string' ? content.trim() : '';
    if (!cleanContent) {
        throw new Error('Nội dung tài liệu không được để trống');
    }
    const safeMetadata =
        metadata && typeof metadata === 'object' && !Array.isArray(metadata)
            ? metadata
            : {};

    const embedding = await createEmbedding(
        cleanContent,
        'RETRIEVAL_DOCUMENT'
    );

    const { data, error } = await getSupabase()
        .from('documents')
        .insert({
            content: cleanContent,
            metadata: safeMetadata,
            embedding,
        })
        .select('id, content, metadata, created_at')
        .single();

    if (error) throw error;
    return data;
}

export async function searchDocuments(
    query,
    { matchThreshold = 0.5, matchCount = 5 } = {}
) {
    const cleanQuery = typeof query === 'string' ? query.trim() : '';
    if (!cleanQuery) {
        throw new Error('Câu truy vấn tìm kiếm không được để trống');
    }

    const threshold = Number(matchThreshold);
    const count = Number(matchCount);
    if (!Number.isFinite(threshold) || threshold < -1 || threshold > 1) {
        throw new Error('matchThreshold phải nằm trong khoảng [-1, 1]');
    }
    if (!Number.isInteger(count) || count < 1 || count > 100) {
        throw new Error('matchCount phải là số nguyên từ 1 đến 100');
    }

    const queryEmbedding = await createEmbedding(cleanQuery, 'RETRIEVAL_QUERY');

    const { data, error } = await getSupabase().rpc('match_documents', {
        query_embedding: queryEmbedding,
        match_threshold: threshold,
        match_count: count,
    });

    if (error) throw error;
    return data ?? [];
}

export async function deleteDocument(id) {
    if (id === undefined || id === null || id === '') {
        throw new Error('ID tài liệu cần xóa không hợp lệ');
    }

    const { error } = await getSupabase()
        .from('documents')
        .delete()
        .eq('id', id);

    if (error) throw error;
}

export function buildKnowledgeEmbeddingText(doc) {
    if (!doc || typeof doc !== 'object') return '';
    const parts = [
        doc.title,
        doc.content,
        Array.isArray(doc.keywords) && doc.keywords.length
            ? `Từ khóa: ${doc.keywords.join(', ')}`
            : '',
        doc.i18n?.en?.title,
        doc.i18n?.en?.content,
    ]
        .map((part) => (typeof part === 'string' ? part.trim() : ''))
        .filter(Boolean);
    return parts.join('\n');
}

export async function deleteKnowledgeVector(mongoId) {
    const key = mongoId ? String(mongoId).trim() : '';
    if (!key) {
        throw new Error('mongoId không hợp lệ');
    }

    const { error } = await getSupabase()
        .from('documents')
        .delete()
        .eq('metadata->>mongoId', key);

    if (error) throw error;
}

// shortcut: insert-then-prune theo metadata->>mongoId thay vì thêm cột source_id unique; thêm cột unique nếu sau này có ghi đồng thời cao trên cùng 1 tài liệu
export async function upsertKnowledgeVector(doc) {
    const mongoId = doc?._id ? String(doc._id).trim() : '';
    if (!mongoId) {
        throw new Error('Tài liệu tri thức thiếu _id để đồng bộ vector');
    }

    if (doc.isDeleted || doc.isActive === false) {
        await deleteKnowledgeVector(mongoId);
        return { action: 'deleted', mongoId };
    }

    const content = buildKnowledgeEmbeddingText(doc);
    if (!content) {
        throw new Error('Nội dung tài liệu tri thức rỗng, không thể tạo vector');
    }

    const embedding = await createEmbedding(content, 'RETRIEVAL_DOCUMENT');
    const metadata = {
        source: 'knowledge_doc',
        mongoId,
        slug: doc.slug || '',
        category: doc.category || 'faq',
        priority: Number(doc.priority || 5),
    };

    const { data, error } = await getSupabase()
        .from('documents')
        .insert({ content, metadata, embedding })
        .select('id')
        .single();

    if (error) throw error;

    // Xóa bản vector cũ (nếu có) sau khi đã lưu bản mới thành công
    const { error: cleanupError } = await getSupabase()
        .from('documents')
        .delete()
        .eq('metadata->>mongoId', mongoId)
        .neq('id', data.id);

    if (cleanupError) {
        console.warn(
            `[VectorSync] Không thể dọn bản vector cũ cho ${mongoId}:`,
            cleanupError.message
        );
    }

    return { action: 'upserted', mongoId, id: data.id };
}

export async function syncKnowledgeDocBestEffort(
    doc,
    { timeoutMs = DEFAULT_SYNC_TIMEOUT_MS } = {}
) {
    if (!isVectorConfigured()) {
        return { synced: false, skipped: true };
    }
    try {
        const result = await withTimeout(
            upsertKnowledgeVector(doc),
            timeoutMs,
            'VectorSync'
        );
        return { synced: true, ...result };
    } catch (error) {
        console.warn(
            `[VectorSync] Bỏ qua lỗi đồng bộ cho ${doc?._id || 'unknown'}:`,
            error?.message || error
        );
        return { synced: false, error: error?.message || 'Vector sync failed' };
    }
}

export async function searchKnowledgeVectors(
    query,
    {
        matchThreshold = 0.5,
        matchCount = 6,
        timeoutMs = DEFAULT_VECTOR_SEARCH_TIMEOUT_MS,
    } = {}
) {
    const cleanQuery = typeof query === 'string' ? query.trim() : '';
    if (!cleanQuery || !isVectorConfigured()) {
        return [];
    }
    try {
        return await withTimeout(
            searchDocuments(cleanQuery, { matchThreshold, matchCount }),
            timeoutMs,
            'VectorSearch'
        );
    } catch (error) {
        console.warn(
            '[VectorSearch] Rơi về tìm kiếm từ khóa:',
            error?.message || error
        );
        return [];
    }
}

const KEYWORD_GEN_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
];

const GENERIC_KEYWORD_BLACKLIST = new Set([
    'nhà hàng',
    'nha hang',
    'restohub',
    'quán',
    'quan',
    'quán ăn',
    'quan an',
    'khách hàng',
    'khach hang',
    'thông tin',
    'thong tin',
    'dịch vụ',
    'dich vu',
    'hỗ trợ',
    'ho tro',
    'món ăn',
    'mon an',
    'chatbot',
    'chính sách',
    'chinh sach',
    'restaurant',
    'customer',
    'information',
    'service',
    'support',
    'policy',
    'faq',
]);

function extractJsonStringArray(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return [];
    const cleaned = text
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

    const tryParse = (str) => {
        try {
            const parsed = JSON.parse(str);
            if (Array.isArray(parsed)) return parsed;
            if (parsed && Array.isArray(parsed.keywords)) return parsed.keywords;
        } catch {
            // Fall through to bracket extraction
        }
        return null;
    };

    const direct = tryParse(cleaned);
    if (direct) return direct;

    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start !== -1 && end > start) {
        const sliced = tryParse(cleaned.slice(start, end + 1));
        if (sliced) return sliced;
    }

    return cleaned
        .split(/[,\n]/)
        .map((s) => s.replace(/^[-*\d.)\s"']+|["'\s]+$/g, '').trim())
        .filter(Boolean);
}

export function sanitizeGeneratedKeywords(rawInput, { maxKeywords = 10 } = {}) {
    const items = Array.isArray(rawInput)
        ? rawInput
        : extractJsonStringArray(rawInput);

    const result = [];
    const seen = new Set();

    for (const item of items) {
        if (typeof item !== 'string') continue;
        const clean = item
            .replace(/<[^>]*>/g, '')
            .replace(/["'`]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 50);

        if (clean.length < 2 || clean.split(' ').length > 4) continue;
        const lower = clean.toLowerCase();
        if (GENERIC_KEYWORD_BLACKLIST.has(lower)) continue;
        if (seen.has(lower)) continue;

        seen.add(lower);
        result.push(clean);
        if (result.length >= maxKeywords) break;
    }

    return result;
}

export async function generateKnowledgeKeywords({
    title,
    content,
    category = '',
    enTitle = '',
    enContent = '',
    timeoutMs = 12000,
} = {}) {
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanContent = typeof content === 'string' ? content.trim() : '';
    if (cleanTitle.length < 3 || cleanContent.length < 10) {
        throw new Error('Cần nhập tiêu đề và nội dung đầy đủ trước khi tạo từ khóa');
    }

    const prompt = [
        'Bạn là trợ lý trích xuất từ khóa tìm kiếm cho kho tri thức chatbot nhà hàng.',
        'Hãy đọc kỹ tiêu đề và nội dung dưới đây rồi trả về ĐÚNG một mảng JSON gồm 6 đến 10 cụm từ khóa NGẮN (chỉ 1 đến 3 từ mỗi cụm, tuyệt đối không viết cả câu dài).',
        'Yêu cầu bắt buộc:',
        '- Mỗi cụm phải ngắn gọn để dễ khớp nguyên cụm trong câu hỏi ngắn của khách. Ví dụ TỐT: "đặt cọc", "tiền cọc", "hủy bàn", "vietqr", "sepay", "deposit". Ví dụ XẤU (quá dài): "thời gian chuyển khoản 15 phút", "chính sách đặt cọc 500k".',
        '- Chỉ bám sát đúng thông tin có trong tiêu đề và nội dung, TUYỆT ĐỐI KHÔNG bịa thêm dịch vụ, giá tiền hay chính sách không có trong bài.',
        '- Gồm từ khóa chính trong bài và 2-3 từ đồng nghĩa ngắn khách hay hỏi (ví dụ bài nói "không giao hàng" có thể kèm "ship", "mang về").',
        '- Có thể kèm 1-2 từ tiếng Anh ngắn nếu phù hợp (như "deposit", "dine-in", "opening hours").',
        '- KHÔNG sinh các từ quá chung chung dễ trùng nhiều bài khác như: nhà hàng, restohub, quán, khách hàng, thông tin, dịch vụ, hỗ trợ, món ăn, chính sách, chatbot.',
        '- Chỉ trả về JSON array thuần túy dạng ["từ khóa 1", "từ khóa 2"], không thêm giải thích.',
        '',
        category ? `Danh mục: ${category}` : '',
        `Tiêu đề: ${cleanTitle}`,
        `Nội dung: ${cleanContent}`,
        enTitle ? `Tiêu đề tiếng Anh: ${String(enTitle).trim()}` : '',
        enContent ? `Nội dung tiếng Anh: ${String(enContent).trim()}` : '',
    ]
        .filter(Boolean)
        .join('\n');

    const ai = getGenAI();
    let lastError = null;

    for (const model of KEYWORD_GEN_MODELS) {
        try {
            const response = await withTimeout(
                ai.models.generateContent({
                    model,
                    contents: prompt,
                    config: {
                        temperature: 0.2,
                        responseMimeType: 'application/json',
                    },
                }),
                timeoutMs,
                `KeywordGen(${model})`
            );

            const keywords = sanitizeGeneratedKeywords(response?.text || '', {
                maxKeywords: 10,
            });
            if (keywords.length > 0) {
                return { keywords, model };
            }
            lastError = new Error('AI không trả về từ khóa hợp lệ');
        } catch (error) {
            lastError = error;
            const status = error?.status || error?.response?.status;
            const msg = String(error?.message || '');
            const retryable =
                status === 429 ||
                status === 503 ||
                status === 404 ||
                error?.code === 'VECTOR_TIMEOUT' ||
                /429|503|quota|overloaded|not found|timed out/i.test(msg);
            if (!retryable) break;
        }
    }

    const err = new Error(
        'AI tạm thời quá tải hoặc chưa thể tạo từ khóa lúc này, bạn vui lòng tự nhập tay hoặc thử lại sau.'
    );
    err.status = 503;
    err.cause = lastError;
    throw err;
}
