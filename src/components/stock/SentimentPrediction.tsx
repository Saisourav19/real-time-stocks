import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TrendingUp, TrendingDown, Minus, RefreshCw, AlertTriangle, Zap, Target, CheckCircle2, XCircle, Clock, DollarSign, Activity, Info } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface SentimentPredictionProps {
  symbol: string;
}

interface AccuracyStats {
  totalPredictions: number;
  verifiedPredictions: number;
  accuratePredictions: number;
  accuracyRate: number;
  byType: {
    bullish: { total: number; correct: number };
    bearish: { total: number; correct: number };
    neutral: { total: number; correct: number };
  };
  avgConfidence: number;
}

interface PredictionHistoryItem {
  id: string;
  prediction: string;
  confidence: number;
  actual_outcome: string | null;
  was_accurate: boolean | null;
  price_at_prediction: number | null;
  price_at_verification: number | null;
  price_change_percent: number | null;
  created_at: string;
  verified_at: string | null;
}

interface PredictionData {
  symbol: string;
  prediction: 'bullish' | 'bearish' | 'neutral';
  confidence: number;
  shortTermOutlook: string;
  mediumTermOutlook: string;
  keyFactors: string[];
  riskLevel: 'low' | 'medium' | 'high';
  sentimentMomentum: 'accelerating' | 'decelerating' | 'stable';
  historicalData: {
    totalArticles: number;
    avgSentiment: number;
    posCount: number;
    negCount: number;
    neuCount: number;
    trend: number;
  };
  livePrice: { price: number; change: number } | null;
  accuracyStats: AccuracyStats;
  predictionHistory: PredictionHistoryItem[];
  generatedAt: string;
  source: 'ai' | 'algorithmic';
  technicalAnalysis?: {
    prediction: 'bullish' | 'bearish' | 'neutral';
    confidence: number;
    reasoning: string;
  };
  sentimentAnalysis?: {
    prediction: 'bullish' | 'bearish' | 'neutral';
    confidence: number;
    reasoning: string;
    source: string;
  };
}

export function SentimentPrediction({ symbol }: SentimentPredictionProps) {
  const [prediction, setPrediction] = useState<PredictionData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const fetchPrediction = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const { data, error: fnError } = await supabase.functions.invoke('predict-sentiment', {
        body: { symbol, includeHistory: true },
      });

      if (fnError) throw fnError;
      setPrediction(data);
      toast.success('Prediction updated', { description: 'Live data fetched successfully' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch prediction';
      setError(message);
      toast.error('Prediction failed', { description: message });
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    if (symbol) {
      fetchPrediction();
    }
  }, [symbol, fetchPrediction]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(fetchPrediction, 60000); // Refresh every minute
    return () => clearInterval(interval);
  }, [autoRefresh, fetchPrediction]);

  const getPredictionIcon = (pred?: string) => {
    switch (pred || prediction?.prediction) {
      case 'bullish': return <TrendingUp className="h-5 w-5 text-green-500" />;
      case 'bearish': return <TrendingDown className="h-5 w-5 text-red-500" />;
      default: return <Minus className="h-5 w-5 text-yellow-500" />;
    }
  };

  const getPredictionColor = () => {
    if (!prediction) return 'bg-muted';
    switch (prediction.prediction) {
      case 'bullish': return 'bg-green-500/10 text-green-500 border-green-500/20';
      case 'bearish': return 'bg-red-500/10 text-red-500 border-red-500/20';
      default: return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20';
    }
  };

  const getRiskColor = () => {
    if (!prediction) return 'secondary';
    switch (prediction.riskLevel) {
      case 'low': return 'default';
      case 'medium': return 'secondary';
      case 'high': return 'destructive';
    }
  };

  const getMomentumIcon = () => {
    if (!prediction) return null;
    switch (prediction.sentimentMomentum) {
      case 'accelerating': return <Zap className="h-4 w-4 text-green-500" />;
      case 'decelerating': return <AlertTriangle className="h-4 w-4 text-red-500" />;
      default: return <Target className="h-4 w-4 text-yellow-500" />;
    }
  };

  if (loading && !prediction) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5 animate-spin" />
            Fetching Live Data...
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-32 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error && !prediction) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-destructive">Prediction Error</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground mb-4">{error}</p>
          <Button onClick={fetchPrediction} variant="outline" size="sm">
            <RefreshCw className="h-4 w-4 mr-2" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!prediction) return null;

  const { accuracyStats, predictionHistory, livePrice } = prediction;

  return (
    <div className="space-y-4">
      {/* Live Price Card */}
      {livePrice && (
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="pt-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-xl">
                  {symbol.endsWith('.NS') ? '₹' : '$'}
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Current Price</div>
                  <div className="text-2xl font-bold">
                    {symbol.endsWith('.NS') ? '₹' : '$'}{livePrice?.price ? livePrice.price.toLocaleString() : '0.00'}
                  </div>
                </div>
              </div>
              <div className={`text-right ${livePrice.change >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                <div className="flex items-center gap-1">
                  {livePrice.change >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                  <span className="text-lg font-semibold">
                    {livePrice?.change !== undefined && livePrice?.change !== null ? `${livePrice.change >= 0 ? '+' : ''}${livePrice.change.toFixed(2)}%` : '0.00%'}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">Today's Shift</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main Prediction Card */}
      <Card className={`border-2 ${getPredictionColor()}`}>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              {getPredictionIcon()}
              AI Sentiment Prediction
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-6 w-6 ml-2 rounded-full hover:bg-muted">
                    <Info className="h-4 w-4 text-muted-foreground" />
                    <span className="sr-only">How is this calculated?</span>
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-2xl bg-card">
                  <DialogHeader>
                    <DialogTitle>How This Prediction is Calculated</DialogTitle>
                    <DialogDescription>
                      Our system uses a multi-factor algorithmic approach to generate these insights.
                    </DialogDescription>
                  </DialogHeader>

                  <div className="space-y-4 text-sm mt-2">
                    <div className="p-3 bg-muted/50 rounded-lg">
                      <h4 className="font-semibold flex items-center gap-2 mb-1">
                        <Activity className="h-4 w-4 text-primary" />
                        Prediction Logic
                      </h4>
                      <p className="text-muted-foreground">
                        The core signal (Bullish/Bearish) is derived from a **Weighted Sentiment Score** of analyzed news articles. We prioritize recent news (last 24h) with a 60% weight and historical trends (last 7 days) with a 40% weight.
                      </p>
                    </div>

                    <div className="grid md:grid-cols-2 gap-4">
                      <div className="p-3 bg-muted/50 rounded-lg">
                        <h4 className="font-semibold flex items-center gap-2 mb-1">
                          <Target className="h-4 w-4 text-blue-500" />
                          Confidence Score
                        </h4>
                        <ul className="list-disc list-inside text-muted-foreground space-y-1">
                          <li><strong>Data Volume:</strong> More articles (&gt;10) = Higher confidence.</li>
                          <li><strong>Consistency:</strong> If all articles agree, confidence boosts.</li>
                          <li><strong>Source Quality:</strong> Credible sources carry more weight.</li>
                        </ul>
                      </div>

                      <div className="p-3 bg-muted/50 rounded-lg">
                        <h4 className="font-semibold flex items-center gap-2 mb-1">
                          <AlertTriangle className="h-4 w-4 text-orange-500" />
                          Risk Level
                        </h4>
                        <ul className="list-disc list-inside text-muted-foreground space-y-1">
                          <li><strong>Count Risk:</strong> High risk if under 5 articles found.</li>
                          <li><strong>Volatility:</strong> High risk if sentiment swings wildly day-to-day.</li>
                        </ul>
                      </div>
                    </div>

                    <div className="p-3 bg-muted/50 rounded-lg">
                      <h4 className="font-semibold flex items-center gap-2 mb-1">
                        <Zap className="h-4 w-4 text-yellow-500" />
                        Momentum Indicator
                      </h4>
                      <p className="text-muted-foreground">
                        We calculate the "Rate of Change" in sentiment. If the average sentiment score today is significantly higher than the 7-day moving average, momentum is <strong>Accelerating</strong>. If it's flattening, it's <strong>Stable</strong>.
                      </p>
                    </div>

                    <div className="text-xs text-muted-foreground border-t pt-2 mt-2">
                      *Note: This is an informational tool and should not be considered financial advice.
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                onClick={() => setAutoRefresh(!autoRefresh)}
                variant={autoRefresh ? 'default' : 'ghost'}
                size="sm"
                className="text-xs"
              >
                <Activity className={`h-4 w-4 mr-1 ${autoRefresh ? 'animate-pulse' : ''}`} />
                {autoRefresh ? 'Live' : 'Auto'}
              </Button>
              <Button onClick={fetchPrediction} variant="ghost" size="sm" disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4 mb-4">
            <div className="text-3xl font-bold capitalize">{prediction.prediction}</div>
            <div className="flex flex-col">
              <span className="text-sm text-muted-foreground">Confidence</span>
              <span className="text-xl font-semibold">{Math.round(prediction.confidence * 100)}%</span>
            </div>
          </div>




          <div className="flex gap-2 flex-wrap mb-6">
            <Badge variant={getRiskColor()}>
              Risk: {prediction.riskLevel}
            </Badge>
            <Badge variant="outline" className="flex items-center gap-1">
              {getMomentumIcon()}
              {prediction.sentimentMomentum}
            </Badge>
            <Badge variant="outline">
              {prediction.source === 'ai' ? '🤖 AI' : '📊 Algorithmic'}
            </Badge>
          </div>

          {/* Dual Prediction Section */}
          {(prediction.technicalAnalysis || prediction.sentimentAnalysis) && (
            <div className="grid md:grid-cols-2 gap-4 pt-4 border-t">
              {/* Technical Analysis Card */}
              <div className="p-4 rounded-lg bg-blue-500/5 border-l-4 border-l-blue-500">
                <div className="flex items-center gap-2 mb-2">
                  <Activity className="h-4 w-4 text-blue-500" />
                  <h4 className="font-semibold text-sm">Technical (52-Wk)</h4>
                </div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant={prediction.technicalAnalysis?.prediction === 'bullish' ? 'default' : prediction.technicalAnalysis?.prediction === 'bearish' ? 'destructive' : 'secondary'} className="text-xs">
                    {prediction.technicalAnalysis?.prediction.toUpperCase()}
                  </Badge>
                  <span className="text-xs text-muted-foreground">Conf: {(prediction.technicalAnalysis?.confidence * 100).toFixed(0)}%</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {prediction.technicalAnalysis?.reasoning}
                </p>
              </div>

              {/* Sentiment Analysis Card */}
              <div className="p-4 rounded-lg bg-purple-500/5 border-l-4 border-l-purple-500">
                <div className="flex items-center gap-2 mb-2">
                  <Target className="h-4 w-4 text-purple-500" />
                  <h4 className="font-semibold text-sm">Live Sentiment</h4>
                </div>
                <div className="flex items-center justify-between mb-2">
                  <Badge className="text-xs bg-purple-500 hover:bg-purple-600">
                    {prediction.sentimentAnalysis?.prediction.toUpperCase()}
                  </Badge>
                  <span className="text-xs text-muted-foreground">Conf: {(prediction.sentimentAnalysis?.confidence * 100).toFixed(0)}%</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {prediction.sentimentAnalysis?.reasoning}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Accuracy Stats Card */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Target className="h-4 w-4" />
            Prediction Accuracy
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <div className="text-center p-3 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold text-primary">
                {accuracyStats.accuracyRate.toFixed(1)}%
              </div>
              <div className="text-xs text-muted-foreground">Overall Accuracy</div>
            </div>
            <div className="text-center p-3 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold">{accuracyStats.totalPredictions}</div>
              <div className="text-xs text-muted-foreground">Total Predictions</div>
            </div>
            <div className="text-center p-3 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold text-green-500">{accuracyStats.accuratePredictions}</div>
              <div className="text-xs text-muted-foreground">Correct</div>
            </div>
            <div className="text-center p-3 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold">{accuracyStats.avgConfidence.toFixed(0)}%</div>
              <div className="text-xs text-muted-foreground">Avg Confidence</div>
            </div>
          </div>

          {/* Accuracy by Type */}
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="p-2 rounded bg-green-500/10">
              <div className="font-medium text-green-500">Bullish</div>
              <div className="text-xs text-muted-foreground">
                {accuracyStats.byType.bullish.correct}/{accuracyStats.byType.bullish.total}
                {accuracyStats.byType.bullish.total > 0 &&
                  ` (${((accuracyStats.byType.bullish.correct / accuracyStats.byType.bullish.total) * 100).toFixed(0)}%)`
                }
              </div>
            </div>
            <div className="p-2 rounded bg-red-500/10">
              <div className="font-medium text-red-500">Bearish</div>
              <div className="text-xs text-muted-foreground">
                {accuracyStats.byType.bearish.correct}/{accuracyStats.byType.bearish.total}
                {accuracyStats.byType.bearish.total > 0 &&
                  ` (${((accuracyStats.byType.bearish.correct / accuracyStats.byType.bearish.total) * 100).toFixed(0)}%)`
                }
              </div>
            </div>
            <div className="p-2 rounded bg-yellow-500/10">
              <div className="font-medium text-yellow-500">Neutral</div>
              <div className="text-xs text-muted-foreground">
                {accuracyStats.byType.neutral.correct}/{accuracyStats.byType.neutral.total}
                {accuracyStats.byType.neutral.total > 0 &&
                  ` (${((accuracyStats.byType.neutral.correct / accuracyStats.byType.neutral.total) * 100).toFixed(0)}%)`
                }
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Prediction History Table */}
      {
        predictionHistory.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Clock className="h-4 w-4" />
                Prediction History
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Prediction</TableHead>
                      <TableHead>Confidence</TableHead>
                      <TableHead>Price</TableHead>
                      <TableHead>Outcome</TableHead>
                      <TableHead>Result</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {predictionHistory.slice(0, 10).map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="text-xs">
                          {new Date(item.created_at).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            {getPredictionIcon(item.prediction)}
                            <span className="capitalize text-sm">{item.prediction}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          {(item.confidence * 100).toFixed(0)}%
                        </TableCell>
                        <TableCell className="text-sm">
                          {item.price_at_prediction && typeof item.price_at_prediction === 'number'
                            ? `${symbol.endsWith('.NS') ? '₹' : '$'}${item.price_at_prediction.toLocaleString()}`
                            : '-'}
                        </TableCell>
                        <TableCell>
                          {item.actual_outcome ? (
                            <div className="flex items-center gap-1">
                              {getPredictionIcon(item.actual_outcome)}
                              <span className="capitalize text-sm">{item.actual_outcome}</span>
                              {item.price_change_percent !== null && item.price_change_percent !== undefined && typeof item.price_change_percent === 'number' ? (
                                <span className={`text-xs ${item.price_change_percent >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                                  ({item.price_change_percent >= 0 ? '+' : ''}{item.price_change_percent.toFixed(1)}%)
                                </span>
                              ) : item.price_change_percent !== null && item.price_change_percent !== undefined && typeof item.price_change_percent === 'string' ? (
                                <span className={`text-xs ${parseFloat(item.price_change_percent) >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                                  ({parseFloat(item.price_change_percent) >= 0 ? '+' : ''}{parseFloat(item.price_change_percent).toFixed(1)}%)
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <Badge variant="outline" className="text-xs">
                              <Clock className="h-3 w-3 mr-1" />
                              Pending
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {item.was_accurate !== null ? (
                            item.was_accurate ? (
                              <CheckCircle2 className="h-5 w-5 text-green-500" />
                            ) : (
                              <XCircle className="h-5 w-5 text-red-500" />
                            )
                          ) : (
                            <Clock className="h-5 w-5 text-muted-foreground" />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )
      }

      {/* Outlook Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Short-Term Outlook (7 days)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{prediction.shortTermOutlook}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Medium-Term Outlook (30 days)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{prediction.mediumTermOutlook}</p>
          </CardContent>
        </Card>
      </div>

      {/* Key Factors */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Key Factors</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {prediction.keyFactors.map((factor, index) => (
              <li key={index} className="flex items-start gap-2 text-sm">
                <span className="text-primary">•</span>
                <span className="text-muted-foreground">{factor}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {/* Historical Data Summary */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Data Summary (30 days)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold">{prediction.historicalData.totalArticles}</div>
              <div className="text-xs text-muted-foreground">Articles Analyzed</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-500">{prediction.historicalData.posCount}</div>
              <div className="text-xs text-muted-foreground">Positive</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-red-500">{prediction.historicalData.negCount}</div>
              <div className="text-xs text-muted-foreground">Negative</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-yellow-500">{prediction.historicalData.neuCount}</div>
              <div className="text-xs text-muted-foreground">Neutral</div>
            </div>
          </div>
          <div className="mt-4 pt-4 border-t text-center">
            <div className="text-sm text-muted-foreground">
              Average Sentiment: <span className={prediction.historicalData.avgSentiment > 0 ? 'text-green-500' : prediction.historicalData.avgSentiment < 0 ? 'text-red-500' : 'text-yellow-500'}>
                {prediction.historicalData.avgSentiment.toFixed(3)}
              </span>
              {' | '}
              Trend: <span className={prediction.historicalData.trend > 0 ? 'text-green-500' : prediction.historicalData.trend < 0 ? 'text-red-500' : 'text-yellow-500'}>
                {prediction.historicalData.trend > 0 ? '+' : ''}{prediction.historicalData.trend.toFixed(3)}
              </span>
            </div>
          </div>
          <div className="mt-2 text-xs text-muted-foreground text-center">
            Generated: {new Date(prediction.generatedAt).toLocaleString()}
          </div>
        </CardContent>
      </Card>
    </div >
  );
}
