"use strict";

const dictionaryFiles = new Map();
const dictionaryParts = { noun: "Noun", verb: "Verb", adj: "Adjective", adv: "Adverb" };
const wordEndings = {
    noun: [["s", ""], ["ses", "s"], ["xes", "x"], ["zes", "z"], ["ches", "ch"], ["shes", "sh"], ["men", "man"], ["ies", "y"]],
    verb: [["s", ""], ["ies", "y"], ["es", "e"], ["es", ""], ["ed", "e"], ["ed", ""], ["ing", "e"], ["ing", ""]],
    adj: [["er", ""], ["est", ""], ["er", "e"], ["est", "e"]],
    adv: []
};

function dictionaryKey(text) {
    return text.normalize("NFC").toLowerCase().replace(/[’‘]/g, "'")
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/\s+/g, "_");
}

async function wordNetEntry(word) {
    const prefix = /^[a-z]{2}/.test(word) ? word.slice(0, 2) : "other";
    if (!dictionaryFiles.has(prefix)) {
        if (dictionaryFiles.size >= 8) dictionaryFiles.delete(dictionaryFiles.keys().next().value);
        dictionaryFiles.set(prefix, fetch(`wn-${prefix}.json`).then(response => {
            // The generated dataset omits empty prefixes.
            if (response.status === 404) return {};
            if (!response.ok) throw Error("Dictionary file unavailable");
            return response.json();
        }).catch(error => {
            dictionaryFiles.delete(prefix);
            throw error;
        }));
    }
    const data = await dictionaryFiles.get(prefix);
    return Object.hasOwn(data, word) ? data[word] : {};
}

async function lookupWord(text) {
    const word = dictionaryKey(text);
    if (!word || word.length > 120) return [];
    const entry = await wordNetEntry(word);
    const groups = await Promise.all(Object.keys(dictionaryParts).map(async part => {
        if (entry[part]) return [{ part, lemma: word, senses: entry[part] }];

        const roots = entry.exceptions?.[part] ?? wordEndings[part]
            .filter(([ending]) => word.length > ending.length && word.endsWith(ending))
            .map(([ending, replacement]) => word.slice(0, -ending.length) + replacement);
        const results = await Promise.all([...new Set(roots)].map(async lemma => ({
            part, lemma, senses: (await wordNetEntry(lemma))[part]
        })));
        return results.filter(result => result.senses);
    }));
    return groups.flat();
}
