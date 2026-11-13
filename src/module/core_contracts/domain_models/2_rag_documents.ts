/**
 * FILE: 2_rag_documents.ts
 * PURPOSE: Defines how uploaded PDFs and lecture notes are broken down into
 * searchable paragraphs ("chunks") for RAG.
 */

import { z } from "zod";
import { randomUUID } from "node:crypto";

// ============================================================================
// OBJECT 4: DocumentChunkRecord
// Purpose: When a student uploads a 50-page PDF, it is split into small chunks.
// When the AI searches notes, the database returns the top matching chunks.
// Rule 4 Note: Module 4.3 will wrap `content_text` inside <untrusted_document_content> tags.
// ============================================================================
export const DocumentChunkRecordSchema = z.object({
    chunk_id: z.string().uuid().default(() => randomUUID()), // Unique ID for this specific paragraph/chunk
    document_id: z.string().uuid(),                          // ID of the parent PDF/Note file
    course_tag: z.string().min(1),                           // Subject filter (e.g., "MATH12", "CS101")
    file_name: z.string().min(1),                            // Original file name (e.g., "derivatives_notes.pdf")
    page_number: z.number().int().min(1),                    // Page number for student citation
    content_text: z.string(),                                // The actual text snippet from the lecture note

    // How closely this chunk matches the search query (0.0 to 1.0).
    // Null when first saving the document; populated when searching.
    similarity_score: z.number().nullable().default(null),
});
export type DocumentChunkRecord = z.infer<typeof DocumentChunkRecordSchema>;