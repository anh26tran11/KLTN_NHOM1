import test from 'node:test';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import {
    EMBEDDING_DIMENSIONS,
    normalizeVector,
    buildKnowledgeEmbeddingText,
    createEmbedding,
    saveDocument,
    searchDocuments,
    deleteDocument,
    upsertKnowledgeVector,
    deleteKnowledgeVector,
    searchKnowledgeVectors,
    sanitizeGeneratedKeywords,
    generateKnowledgeKeywords,
} from './vector.service.js';
import {
    mergeHybridKnowledgeDocs,
    formatKnowledgeDocsForPrompt,
} from '../utils/knowledgeCache.js';

const SAMPLE_DOCS = [
    {
        _id: 'doc-hours',
        slug: 'gio-mo-cua',
        category: 'policy',
        priority: 9,
        title: 'Giờ mở cửa & Khung giờ đặt bàn',
        content: 'Mở cửa từ 08:00 đến 22:00. Khung giờ đặt bàn gồm ca trưa và ca tối.',
        keywords: ['giờ mở cửa', 'đặt bàn'],
    },
    {
        _id: 'doc-deposit',
        slug: 'dat-coc-huy-ban',
        category: 'booking_guide',
        priority: 9,
        title: 'Chính sách đặt cọc 500.000đ & Hủy bàn',
        content: 'Đặt bàn cọc 500.000 VNĐ qua SePay VietQR trong 15 phút, khấu trừ vào hóa đơn.',
        keywords: ['đặt cọc', 'hủy bàn'],
    },
    {
        _id: 'doc-dinein',
        slug: 'phuc-vu-tai-cho',
        category: 'faq',
        priority: 8,
        title: 'Chính sách phục vụ tại chỗ',
        content: 'Nhà hàng chỉ phục vụ trực tiếp tại chỗ, không hỗ trợ mang về hay giao hàng.',
        keywords: ['dine-in', 'giao hàng', 'mang về'],
    },
    {
        _id: 'doc-drinks',
        slug: 'do-uong',
        category: 'menu_guide',
        priority: 7,
        title: 'Gợi ý đồ uống giải khát',
        content: 'Có Trà Đào Sả Cam Tươi, Cà Phê Sữa Đá và Bia Heineken.',
        keywords: ['đồ uống', 'trà', 'bia'],
    },
];

test('normalizeVector produces unit L2 length and preserves zero vector', () => {
    const unit = normalizeVector([3, 4]);
    assert.ok(Math.abs(unit[0] - 0.6) < 1e-12);
    assert.ok(Math.abs(unit[1] - 0.8) < 1e-12);

    assert.deepEqual(normalizeVector([0, 0, 0]), [0, 0, 0]);
    assert.throws(() => normalizeVector([]), /không hợp lệ/);
});

test('validates empty inputs and out-of-range search options', async () => {
    await assert.rejects(() => createEmbedding('   '), /không được để trống/);
    await assert.rejects(() => saveDocument(''), /không được để trống/);
    await assert.rejects(() => searchDocuments('  '), /không được để trống/);
    await assert.rejects(
        () => searchDocuments('phở bò', { matchThreshold: 2 }),
        /matchThreshold/
    );
    await assert.rejects(
        () => searchDocuments('phở bò', { matchCount: 0 }),
        /matchCount/
    );
    await assert.rejects(() => deleteDocument(null), /không hợp lệ/);
});

test('buildKnowledgeEmbeddingText includes Vietnamese, keywords, and English i18n', () => {
    const text = buildKnowledgeEmbeddingText({
        title: 'Giờ mở cửa',
        content: 'Mở 8h - 22h',
        keywords: ['giờ', 'mở cửa'],
        i18n: { en: { title: 'Opening Hours', content: 'Open 8am - 10pm' } },
    });
    assert.match(text, /Giờ mở cửa/);
    assert.match(text, /Từ khóa: giờ, mở cửa/);
    assert.match(text, /Opening Hours/);
});

test('mergeHybridKnowledgeDocs ranks dual matches first, lifts semantic synonym hits, ignores inactive docs, and falls back safely', () => {
    // 1. Trùng từ khóa "đặt bàn" nhưng câu hỏi nói về hủy & mất tiền -> bài khớp cả 2 đứng đầu
    const dual = mergeHybridKnowledgeDocs(
        SAMPLE_DOCS,
        'hủy đặt bàn có mất tiền cọc không?',
        [
            { metadata: { mongoId: 'doc-deposit' }, similarity: 0.82 },
            { metadata: { mongoId: 'doc-hours' }, similarity: 0.56 },
        ]
    );
    assert.equal(dual.rankedDocs[0]._id, 'doc-deposit');
    assert.equal(dual.matchedDoc._id, 'doc-deposit');
    assert.equal(dual.vectorHitCount, 2);

    // 2. Khách hỏi đồng nghĩa hoàn toàn không trùng từ khóa ("ship về nhà") -> vector kéo đúng bài lên
    const synonym = mergeHybridKnowledgeDocs(
        SAMPLE_DOCS,
        'quán có ship đồ ăn về nhà không?',
        [
            { metadata: { mongoId: 'doc-disabled-stale' }, similarity: 0.95 },
            { metadata: { mongoId: 'doc-dinein' }, similarity: 0.78 },
        ]
    );
    assert.equal(synonym.rankedDocs[0]._id, 'doc-dinein');
    assert.equal(synonym.matchedDoc._id, 'doc-dinein');
    // Bài đã tắt/xóa (doc-disabled-stale) bị loại khỏi kết quả
    assert.equal(synonym.vectorHitCount, 1);

    // 3. Priority thấp hơn nhưng liên quan thực sự vẫn thắng bài priority cao hơn không liên quan
    const priorityCheck = mergeHybridKnowledgeDocs(
        SAMPLE_DOCS,
        'có trà đào hay bia mát lạnh không?',
        [{ metadata: { mongoId: 'doc-drinks' }, similarity: 0.75 }]
    );
    assert.equal(priorityCheck.rankedDocs[0]._id, 'doc-drinks');

    // 4. Câu chào/câu chung chung có độ tương đồng ngang nhau (chênh lệch nhỏ) không được nhận nhầm matchedDoc
    const ambiguous = mergeHybridKnowledgeDocs(SAMPLE_DOCS, 'cho xem thực đơn', [
        { metadata: { mongoId: 'doc-drinks' }, similarity: 0.70 },
        { metadata: { mongoId: 'doc-dinein' }, similarity: 0.69 },
    ]);
    assert.equal(ambiguous.matchedDoc, null);

    // 5. Khi Supabase lỗi/timeout (vectorHits = []) -> rơi về tìm từ khóa + priority bình thường
    const fallback = mergeHybridKnowledgeDocs(
        SAMPLE_DOCS,
        'giờ mở cửa quán mấy giờ',
        []
    );
    assert.equal(fallback.rankedDocs[0]._id, 'doc-hours');
    assert.equal(fallback.vectorHitCount, 0);

    // 6. Truy vấn chéo ngôn ngữ (Anh -> Việt) với bài ưu tiên thấp (P5) không có từ khóa vẫn khớp khi độ tương đồng vượt trội
    const docsWithParking = [
        ...SAMPLE_DOCS,
        {
            _id: 'doc-parking',
            slug: 'bai-do-xe',
            category: 'faq',
            priority: 5,
            title: 'Bãi đỗ xe',
            content: 'Bãi đỗ xe của RestoHub có 50 chỗ',
            keywords: [],
        },
    ];
    const crossLingual = mergeHybridKnowledgeDocs(
        docsWithParking,
        'Where can i park my bike?',
        [
            { metadata: { mongoId: 'doc-parking' }, similarity: 0.6123 },
            { metadata: { mongoId: 'doc-deposit' }, similarity: 0.5433 },
        ]
    );
    assert.equal(crossLingual.rankedDocs[0]._id, 'doc-parking');
    assert.equal(crossLingual.matchedDoc?._id, 'doc-parking');

    // Nhiễu đồng đều (~0.63 vs ~0.62, margin < 0.04) vẫn không nhận nhầm matchedDoc
    const flatNoise = mergeHybridKnowledgeDocs(docsWithParking, 'xin chào', [
        { metadata: { mongoId: 'doc-deposit' }, similarity: 0.6306 },
        { metadata: { mongoId: 'doc-hours' }, similarity: 0.6207 },
    ]);
    assert.equal(flatNoise.matchedDoc, null);

    const prompt = formatKnowledgeDocsForPrompt(fallback.rankedDocs, 'vi');
    assert.match(prompt, /\[KHO TRI THỨC NHÀ HÀNG ĐANG KÍCH HOẠT\]/);
});

test('sanitizeGeneratedKeywords filters generic words, overly long phrases, HTML, duplicates, and fenced JSON', () => {
    const raw =
        '```json\n["nhà hàng", "RestoHub", "tiền cọc", "TIỀN CỌC", "<b>hủy bàn</b>", "vietqr", "thời gian chuyển khoản trong 15 phút", "dịch vụ", "x"]\n```';
    const cleaned = sanitizeGeneratedKeywords(raw);
    assert.deepEqual(cleaned, ['tiền cọc', 'hủy bàn', 'vietqr']);
});

test(
    'live: generates clean relevant keywords from title and content via Gemini',
    { skip: process.env.LIVE_TEST !== '1' },
    async () => {
        dotenv.config({ path: new URL('../.env', import.meta.url) });

        const { keywords, model } = await generateKnowledgeKeywords({
            title: 'Chính sách đặt cọc 500.000đ & Hủy bàn',
            category: 'booking_guide',
            content:
                'Mỗi lượt đặt bàn trực tuyến áp dụng tiền cọc giữ chỗ 500.000 VNĐ thanh toán qua SePay VietQR trong vòng 15 phút (tự động hủy nếu quá hạn). Tiền cọc được khấu trừ 100% vào tổng hóa đơn khi dùng bữa tại nhà hàng.',
        });
        assert.ok(model);
        assert.ok(keywords.length >= 4 && keywords.length <= 10);
        const lowerList = keywords.map((k) => k.toLowerCase());
        assert.ok(!lowerList.includes('nhà hàng'));
        assert.ok(!lowerList.includes('restohub'));
        assert.ok(
            lowerList.some((k) => /cọc|hủy|vietqr|sepay|deposit/i.test(k)),
            `Expected domain keywords, got: ${keywords.join(', ')}`
        );
    }
);

test(
    'live: upserts knowledge vector, searches semantically, updates without duplicates, and cleans up',
    { skip: process.env.LIVE_TEST !== '1' },
    async () => {
        dotenv.config({ path: new URL('../.env', import.meta.url) });

        const embedding = await createEmbedding(
            'Phở bò tái nạm nước dùng ninh xương 12 tiếng.',
            'RETRIEVAL_DOCUMENT'
        );
        assert.equal(embedding.length, EMBEDDING_DIMENSIONS);
        const norm = Math.sqrt(embedding.reduce((s, v) => s + v * v, 0));
        assert.ok(Math.abs(norm - 1) < 1e-6);

        const smokeMongoId = `smoke-${Date.now()}`;
        try {
            const first = await upsertKnowledgeVector({
                _id: smokeMongoId,
                slug: 'smoke-test-doc',
                category: 'faq',
                priority: 5,
                isActive: true,
                isDeleted: false,
                title: 'Chính sách gửi xe miễn phí',
                content: 'Nhà hàng có hầm giữ xe máy và ô tô hoàn toàn miễn phí cho thực khách.',
                keywords: ['gửi xe', 'đậu ô tô'],
            });
            assert.equal(first.action, 'upserted');

            // Upsert lần 2 trên cùng mongoId phải thay thế bản cũ, không để trùng
            const second = await upsertKnowledgeVector({
                _id: smokeMongoId,
                slug: 'smoke-test-doc',
                category: 'faq',
                priority: 5,
                isActive: true,
                isDeleted: false,
                title: 'Chính sách bãi đỗ xe',
                content: 'Nhà hàng hỗ trợ đỗ ô tô và xe máy miễn phí ngay trước sảnh.',
                keywords: ['bãi đỗ xe', 'ô tô'],
            });
            assert.equal(second.action, 'upserted');
            assert.notEqual(second.id, first.id);

            const hits = await searchKnowledgeVectors(
                'đi xe hơi tới quán có chỗ đậu không?',
                { matchThreshold: 0.4, matchCount: 5, timeoutMs: 5000 }
            );
            const matchingRows = hits.filter(
                (row) => row?.metadata?.mongoId === smokeMongoId
            );
            assert.equal(
                matchingRows.length,
                1,
                'Expected exactly 1 non-duplicate vector row for mongoId'
            );
            assert.ok(matchingRows[0].similarity > 0.4);
        } finally {
            await deleteKnowledgeVector(smokeMongoId);
        }
    }
);
