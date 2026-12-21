import { toNano } from "./money.js";
export const STATUS_TIERS = [
    { key: "pushok", title: "Пушок", genitive: "Пушка", level: 1, fromNano: 0n, dailyBonusStars: 0 },
    {
        key: "prygun",
        title: "Прыгун",
        genitive: "Прыгуна",
        level: 2,
        fromNano: toNano("100"),
        dailyBonusStars: 1,
    },
    {
        key: "ushastik",
        title: "Ушастик",
        genitive: "Ушастика",
        level: 3,
        fromNano: toNano("500"),
        dailyBonusStars: 2,
    },
    {
        key: "velikan",
        title: "Кроличий великан",
        genitive: "Кроличьего великана",
        level: 4,
        fromNano: toNano("2000"),
        dailyBonusStars: 4,
    },
    {
        key: "korol",
        title: "Заячий король",
        genitive: "Заячьего короля",
        level: 5,
        fromNano: toNano("10000"),
        dailyBonusStars: 7,
    },
];
export function statusForSpent(spentNano) {
    const spent = spentNano < 0n ? 0n : spentNano;
    let index = 0;
    for (let i = 0; i < STATUS_TIERS.length; i += 1) {
        if (spent >= STATUS_TIERS[i].fromNano)
            index = i;
        else
            break;
    }
    const tier = STATUS_TIERS[index];
    const nextTier = STATUS_TIERS[index + 1] ?? null;
    if (!nextTier) {
        return {
            key: tier.key,
            title: tier.title,
            level: tier.level,
            spentNano: spent,
            dailyBonusStars: tier.dailyBonusStars,
            progress: 100,
            next: null,
        };
    }
    const span = nextTier.fromNano - tier.fromNano;
    const rawProgress = span > 0n ? Number(((spent - tier.fromNano) * 10000n) / span) / 100 : 100;
    return {
        key: tier.key,
        title: tier.title,
        level: tier.level,
        spentNano: spent,
        dailyBonusStars: tier.dailyBonusStars,
        progress: Math.max(0, Math.min(100, rawProgress)),
        next: {
            title: nextTier.title,
            genitive: nextTier.genitive,
            level: nextTier.level,
            fromNano: nextTier.fromNano,
            remainingNano: nextTier.fromNano - spent,
        },
    };
}
